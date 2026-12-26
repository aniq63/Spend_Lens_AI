
import calendar
import json
import os

from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from dotenv import load_dotenv
from groq import Groq
from sqlalchemy import func
from sqlalchemy.orm import Session

from api.database.models import (
    Category,
    MonthlyReport,
    Profile,
    Receipt,
    ReceiptItem,
)
from api.services.notification_service import NotificationService
from api.utilis.logging import logger


load_dotenv()


class MonthlyReportService:

    MODEL_NAME = "openai/gpt-oss-20b"

    @staticmethod
    def _month_dates(year: int, month: int):

        start = date(year, month, 1)

        if month == 12:
            end = date(year + 1, 1, 1)
        else:
            end = date(year, month + 1, 1)

        return start, end

    @staticmethod
    def _money(value) -> Decimal:

        return Decimal(str(value or 0)).quantize(
            Decimal("0.01"),
            rounding=ROUND_HALF_UP,
        )

    @staticmethod
    def _get_preferred_currency(
        db: Session,
        user_id: UUID,
    ) -> str:

        profile = (
            db.query(Profile)
            .filter(Profile.id == user_id)
            .first()
        )

        if not profile:
            raise ValueError("User profile not found")

        return profile.preferred_currency_code

    @staticmethod
    def _spending_by_currency(
        db: Session,
        user_id: UUID,
        start: date,
        end: date,
    ) -> dict:

        rows = (
            db.query(
                Receipt.currency_code,
                func.coalesce(func.sum(Receipt.total), 0).label("total"),
                func.count(Receipt.id).label("receipt_count"),
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
            )
            .group_by(Receipt.currency_code)
            .all()
        )

        return {
            row.currency_code: {
                "total": MonthlyReportService._money(row.total),
                "receipt_count": row.receipt_count,
            }
            for row in rows
        }

    @staticmethod
    def _category_breakdown(
        db: Session,
        user_id: UUID,
        start: date,
        end: date,
        currency_code: str,
    ) -> list:

        rows = (
            db.query(
                ReceiptItem.category_id,
                Category.name,
                func.sum(ReceiptItem.line_total).label("amount"),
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
                ReceiptItem.user_id == user_id,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
                Receipt.currency_code == currency_code,
            )
            .group_by(
                ReceiptItem.category_id,
                Category.name,
            )
            .order_by(func.sum(ReceiptItem.line_total).desc())
            .all()
        )

        return [
            {
                "category_id": str(row.category_id) if row.category_id else None,
                "category_name": row.name or "Uncategorized",
                "amount": MonthlyReportService._money(row.amount),
            }
            for row in rows
        ]

    @staticmethod
    def _generate_ai_summary(
        metrics: dict,
        highlights: list,
    ) -> str | None:

        api_key = os.getenv("GROQ_API_KEY")

        if not api_key:
            logger.warning(
                "GROQ_API_KEY missing. Monthly report will have no AI summary."
            )
            return None

        try:
            client = Groq(api_key=api_key)

            prompt = f"""
You are SpendLens AI, a personal finance report writer.

Write a clear and helpful monthly spending summary.

Use ONLY the financial metrics provided below.

METRICS:
{json.dumps(metrics, default=str, ensure_ascii=False)}

CALCULATED HIGHLIGHTS:
{json.dumps(highlights, default=str, ensure_ascii=False)}

RULES:
- Do not calculate or modify any financial numbers.
- Do not add numbers that are not present in the input.
- Never combine different currencies.
- Explain the biggest spending category if available.
- Explain the month-over-month change if available.
- Mention missing or insufficient data honestly.
- Do not invent income, budgets or savings.
- Avoid judgemental language.
- Give at most three practical observations.
- Use a friendly, concise tone.
- Do not use markdown tables.
"""

            response = client.chat.completions.create(
                model=MonthlyReportService.MODEL_NAME,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You explain verified financial metrics. "
                            "Never perform financial calculations."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
                temperature=0.2,
                max_completion_tokens=700,
            )

            return (
                response.choices[0].message.content or ""
            ).strip() or None

        except Exception:
            logger.exception("Monthly report AI summary generation failed")
            return None

    @staticmethod
    def generate_report(
        db: Session,
        user_id: UUID,
        year: int,
        month: int,
    ) -> MonthlyReport:

        today = date.today()

        if month < 1 or month > 12:
            raise ValueError("Month must be between 1 and 12")

        if (year, month) > (today.year, today.month):
            raise ValueError("Cannot generate a report for a future month")

        start, end = MonthlyReportService._month_dates(year, month)

        previous_end = start
        previous_start = (
            date(year - 1, 12, 1)
            if month == 1
            else date(year, month - 1, 1)
        )

        currency = MonthlyReportService._get_preferred_currency(
            db,
            user_id,
        )

        currency_breakdown = MonthlyReportService._spending_by_currency(
            db,
            user_id,
            start,
            end,
        )

        previous_breakdown = MonthlyReportService._spending_by_currency(
            db,
            user_id,
            previous_start,
            previous_end,
        )

        selected = currency_breakdown.get(
            currency,
            {"total": Decimal("0.00"), "receipt_count": 0},
        )

        previous = previous_breakdown.get(
            currency,
            {"total": Decimal("0.00"), "receipt_count": 0},
        )

        total = MonthlyReportService._money(selected["total"])
        previous_total = MonthlyReportService._money(previous["total"])

        percentage_change = None

        if previous_total != 0:
            percentage_change = (
                (total - previous_total)
                / previous_total
                * Decimal("100")
            ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

        # Current month: calculate average through today.
        # Historical month: use all calendar days in that month.
        period_last_day = end - __import__("datetime").timedelta(days=1)
        effective_last_day = min(today, period_last_day)
        elapsed_days = max(
            1,
            (effective_last_day - start).days + 1,
        )

        daily_average = (
            total / Decimal(elapsed_days)
        ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

        biggest_expense = (
            db.query(func.max(Receipt.total))
            .filter(
                Receipt.user_id == user_id,
                Receipt.currency_code == currency,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
            )
            .scalar()
            or Decimal("0")
        )

        categories = MonthlyReportService._category_breakdown(
            db,
            user_id,
            start,
            end,
            currency,
        )

        top_category = categories[0] if categories else None

        highlights = []

        if top_category:
            highlights.append({
                "type": "top_category",
                "title": "Top spending category",
                "category": top_category["category_name"],
                "amount": float(top_category["amount"]),
                "currency": currency,
            })

        if previous_total > 0:
            highlights.append({
                "type": "monthly_comparison",
                "title": "Compared with previous month",
                "percentage_change": float(percentage_change),
                "direction": (
                    "increase" if percentage_change > 0
                    else "decrease" if percentage_change < 0
                    else "unchanged"
                ),
            })

        if biggest_expense:
            highlights.append({
                "type": "biggest_expense",
                "title": "Biggest expense",
                "amount": float(biggest_expense),
                "currency": currency,
            })

        metrics = {
            "currency": currency,
            "total_spending": float(total),
            "previous_month_spending": float(previous_total),
            "percentage_change": (
                float(percentage_change)
                if percentage_change is not None
                else None
            ),
            "receipt_count": selected["receipt_count"],
            "previous_month_receipt_count": previous["receipt_count"],
            "biggest_expense": float(biggest_expense),
            "daily_average": float(daily_average),
            "calendar_days_elapsed": elapsed_days,
            "category_breakdown": [
                {
                    **category,
                    "amount": float(category["amount"]),
                }
                for category in categories
            ],
            "currency_breakdown": {
                code: {
                    "total": float(values["total"]),
                    "receipt_count": values["receipt_count"],
                }
                for code, values in currency_breakdown.items()
            },
        }

        # Upsert the report using the existing unique constraint.
        report = (
            db.query(MonthlyReport)
            .filter(
                MonthlyReport.user_id == user_id,
                MonthlyReport.year == year,
                MonthlyReport.month == month,
            )
            .first()
        )

        is_new_report = report is None

        if report is None:
            report = MonthlyReport(
                user_id=user_id,
                year=year,
                month=month,
                period_start=start,
                period_end=end,
            )
            db.add(report)

        report.status = "processing"
        report.total_spending = total
        report.previous_month_spending = previous_total
        report.percentage_change = percentage_change
        report.top_category_id = (
            UUID(top_category["category_id"])
            if top_category and top_category["category_id"]
            else None
        )
        report.top_category_amount = (
            top_category["amount"] if top_category else None
        )
        report.transaction_count = selected["receipt_count"]
        report.biggest_expense = MonthlyReportService._money(biggest_expense)
        report.daily_average = daily_average
        report.metrics = metrics
        report.highlights = highlights

        db.commit()
        db.refresh(report)

        # The LLM only explains the calculated metrics.
        report.ai_summary = MonthlyReportService._generate_ai_summary(
            metrics,
            highlights,
        )

        report.status = "completed"
        report.generated_at = datetime.now(timezone.utc)

        try:
            if is_new_report:
                NotificationService.create_notification(
                    db=db,
                    user_id=user_id,
                    notification_type="monthly_report",
                    title="Your monthly report is ready",
                    message=(
                        f"Your {calendar.month_name[month]} {year} "
                        "spending report is ready to view."
                    ),
                    reference_id=report.id,
                    reference_type="monthly_report",
                    commit=False,
                )

            db.commit()
            db.refresh(report)

        except Exception:
            db.rollback()
            logger.exception(
                "Failed to finalize monthly report %s",
                report.id,
            )
            raise

        logger.info(
            "Monthly report generated for user %s, period %s-%s",
            user_id,
            year,
            month,
        )

        return report

    @staticmethod
    def get_report(
        db: Session,
        user_id: UUID,
        year: int,
        month: int,
    ):

        return (
            db.query(MonthlyReport)
            .filter(
                MonthlyReport.user_id == user_id,
                MonthlyReport.year == year,
                MonthlyReport.month == month,
            )
            .first()
        )

    @staticmethod
    def get_reports(
        db: Session,
        user_id: UUID,
        limit: int = 12,
        offset: int = 0,
    ):

        return (
            db.query(MonthlyReport)
            .filter(MonthlyReport.user_id == user_id)
            .order_by(
                MonthlyReport.year.desc(),
                MonthlyReport.month.desc(),
            )
            .offset(offset)
            .limit(limit)
            .all()
        )
