
import json
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from groq import Groq
from sqlalchemy import func
from sqlalchemy.orm import Session

from api.database.models import (
    AssistantConversation,
    AssistantMessage,
    Category,
    Profile,
    Receipt,
    ReceiptItem,
)
from api.utilis.logging import logger

import os
from dotenv import load_dotenv

load_dotenv()


class AssistantService:

    MODEL_NAME = "openai/gpt-oss-20b"
    HISTORY_LIMIT = 12

    def __init__(self):
        api_key = os.getenv("GROQ_API_KEY")

        if not api_key:
            raise ValueError("GROQ_API_KEY is missing from .env")

        self.client = Groq(api_key=api_key)

    @staticmethod
    def create_conversation(
        db: Session,
        user_id: UUID,
        title: str | None = None,
    ) -> AssistantConversation:

        conversation = AssistantConversation(
            user_id=user_id,
            title=title or "New conversation",
        )

        db.add(conversation)
        db.commit()
        db.refresh(conversation)

        return conversation

    @staticmethod
    def get_conversations(
        db: Session,
        user_id: UUID,
        limit: int = 30,
        offset: int = 0,
    ):

        return (
            db.query(AssistantConversation)
            .filter(AssistantConversation.user_id == user_id)
            .order_by(AssistantConversation.updated_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

    @staticmethod
    def get_conversation(
        db: Session,
        user_id: UUID,
        conversation_id: UUID,
    ):

        return (
            db.query(AssistantConversation)
            .filter(
                AssistantConversation.id == conversation_id,
                AssistantConversation.user_id == user_id,
            )
            .first()
        )

    @staticmethod
    def get_messages(
        db: Session,
        user_id: UUID,
        conversation_id: UUID,
    ):

        return (
            db.query(AssistantMessage)
            .filter(
                AssistantMessage.user_id == user_id,
                AssistantMessage.conversation_id == conversation_id,
            )
            .order_by(AssistantMessage.created_at.asc())
            .all()
        )

    @staticmethod
    def delete_conversation(
        db: Session,
        user_id: UUID,
        conversation_id: UUID,
    ) -> bool:

        conversation = AssistantService.get_conversation(
            db,
            user_id,
            conversation_id,
        )

        if not conversation:
            return False

        # Messages are deleted by the database FK cascade.
        db.delete(conversation)
        db.commit()

        return True

    @staticmethod
    def _decimal(value):
        return float(value or Decimal("0"))

    @staticmethod
    def build_financial_context(
        db: Session,
        user_id: UUID,
    ) -> dict:

        today = date.today()
        month_start = today.replace(day=1)
        previous_month_end = month_start
        previous_month_start = (
            (month_start - timedelta(days=1)).replace(day=1)
        )

        profile = (
            db.query(Profile)
            .filter(Profile.id == user_id)
            .first()
        )

        preferred_currency = (
            profile.preferred_currency_code
            if profile
            else "USD"
        )

        current_totals = (
            db.query(
                Receipt.currency_code,
                func.sum(Receipt.total).label("total"),
                func.count(Receipt.id).label("count"),
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.receipt_date >= month_start,
                Receipt.receipt_date <= today,
            )
            .group_by(Receipt.currency_code)
            .all()
        )

        previous_totals = (
            db.query(
                Receipt.currency_code,
                func.sum(Receipt.total).label("total"),
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.receipt_date >= previous_month_start,
                Receipt.receipt_date < previous_month_end,
            )
            .group_by(Receipt.currency_code)
            .all()
        )

        category_totals = (
            db.query(
                Category.name,
                ReceiptItem.category_id,
                func.sum(ReceiptItem.line_total).label("amount"),
                Receipt.currency_code,
            )
            .join(
                Receipt,
                Receipt.id == ReceiptItem.receipt_id,
            )
            .outerjoin(
                Category,
                Category.id == ReceiptItem.category_id,
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.receipt_date >= month_start,
                Receipt.receipt_date <= today,
            )
            .group_by(
                Category.name,
                ReceiptItem.category_id,
                Receipt.currency_code,
            )
            .all()
        )

        recent_receipts = (
            db.query(Receipt)
            .filter(Receipt.user_id == user_id)
            .order_by(Receipt.receipt_date.desc())
            .limit(5)
            .all()
        )

        return {
            "today": today.isoformat(),
            "preferred_currency": preferred_currency,
            "current_month": {
                row.currency_code: {
                    "total": AssistantService._decimal(row.total),
                    "receipt_count": row.count,
                }
                for row in current_totals
            },
            "previous_month": {
                row.currency_code: AssistantService._decimal(row.total)
                for row in previous_totals
            },
            "category_spending": [
                {
                    "category": row.name or "Uncategorized",
                    "amount": AssistantService._decimal(row.amount),
                    "currency": row.currency_code,
                }
                for row in category_totals
            ],
            "recent_receipts": [
                {
                    "date": receipt.receipt_date.isoformat(),
                    "merchant": receipt.description,
                    "total": AssistantService._decimal(receipt.total),
                    "currency": receipt.currency_code,
                }
                for receipt in recent_receipts
            ],
        }

    @staticmethod
    def _get_history(
        db: Session,
        user_id: UUID,
        conversation_id: UUID,
    ):

        messages = (
            db.query(AssistantMessage)
            .filter(
                AssistantMessage.user_id == user_id,
                AssistantMessage.conversation_id == conversation_id,
            )
            .order_by(AssistantMessage.created_at.desc())
            .limit(AssistantService.HISTORY_LIMIT)
            .all()
        )

        messages.reverse()

        return [
            {
                "role": message.role,
                "content": message.content,
            }
            for message in messages
        ]

    def send_message(
        self,
        db: Session,
        user_id: UUID,
        conversation: AssistantConversation,
        user_content: str,
    ):

        user_content = user_content.strip()

        if not user_content:
            raise ValueError("Message cannot be empty")

        # Save the user's message first.
        user_message = AssistantMessage(
            conversation_id=conversation.id,
            user_id=user_id,
            role="user",
            content=user_content,
        )

        db.add(user_message)

        if conversation.title in (None, "New conversation"):
            conversation.title = user_content[:70]

        db.commit()
        db.refresh(user_message)

        try:
            financial_context = self.build_financial_context(
                db,
                user_id,
            )

            history = self._get_history(
                db,
                user_id,
                conversation.id,
            )

            system_prompt = f"""
You are SpendLens AI, a personal expense intelligence assistant.

Your purpose is to help the user understand their recorded expenses.

FINANCIAL DATA:
{json.dumps(financial_context, ensure_ascii=False)}

IMPORTANT RULES:

1. Use only the supplied financial data and conversation history.
2. Never invent transactions, merchants, categories or amounts.
3. Never calculate or estimate financial totals yourself.
4. Use the SQL-calculated figures exactly as provided.
5. Do not add amounts from different currencies.
6. If the user asks for data that is not available, explain that.
7. Do not claim access to bank accounts or external financial data.
8. Do not claim that a budget exists; no budget data is supplied.
9. Give practical, understandable explanations.
10. Keep answers concise and conversational.
11. Use the user's preferred currency when discussing the
    preferred-currency figures.
12. Distinguish item-level category totals from receipt totals:
    item totals may not include taxes or discounts.

Today's date: {date.today().isoformat()}
Preferred currency: {financial_context["preferred_currency"]}
"""

            messages = [
                {"role": "system", "content": system_prompt},
                *history,
            ]

            response = self.client.chat.completions.create(
                model=self.MODEL_NAME,
                messages=messages,
                temperature=0.3,
                max_completion_tokens=1200,
            )

            assistant_content = (
                response.choices[0].message.content or ""
            ).strip()

            if not assistant_content:
                raise RuntimeError("Groq returned an empty response")

            assistant_message = AssistantMessage(
                conversation_id=conversation.id,
                user_id=user_id,
                role="assistant",
                content=assistant_content,
                metadata_={
                    "model": self.MODEL_NAME,
                },
            )

            db.add(assistant_message)
            db.commit()
            db.refresh(assistant_message)

            # Update conversation's activity timestamp.
            db.refresh(conversation)

            logger.info(
                "Assistant response saved for conversation %s",
                conversation.id,
            )

            return user_message, assistant_message

        except Exception:
            db.rollback()
            logger.exception("AI assistant message generation failed")
            raise
