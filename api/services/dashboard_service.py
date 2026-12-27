import calendar

from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import and_, func, extract
from sqlalchemy.orm import Session

from api.database.models import (
    Profile,
    Receipt,
    ReceiptItem,
    Category,
    Merchant,
)


class DashboardService:

    @staticmethod
    def _month_range(year: int, month: int):
        start = date(year, month, 1)

        if month == 12:
            end = date(year + 1, 1, 1)
        else:
            end = date(year, month + 1, 1)

        return start, end

    @staticmethod
    def _percentage_change(current, previous):
        current = Decimal(str(current or 0))
        previous = Decimal(str(previous or 0))

        if previous == 0:
            return 100.0 if current > 0 else 0.0

        return round(
            float(((current - previous) / previous) * 100),
            2,
        )

    @staticmethod
    def get_dashboard(db: Session, user_id: UUID):

        today = date.today()

        current_start, current_end = (
            DashboardService._month_range(
                today.year,
                today.month,
            )
        )

        if today.month == 1:
            previous_start, previous_end = (
                DashboardService._month_range(
                    today.year - 1,
                    12,
                )
            )
        else:
            previous_start, previous_end = (
                DashboardService._month_range(
                    today.year,
                    today.month - 1,
                )
            )

        profile = (
            db.query(Profile)
            .filter(Profile.id == user_id)
            .first()
        )

        if not profile:
            raise ValueError("User profile not found")

        currency = profile.preferred_currency_code

        # Current month spending
        current_data = (
            db.query(
                func.coalesce(
                    func.sum(Receipt.total),
                    0,
                ),
                func.count(Receipt.id),
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.currency_code == currency,
                Receipt.receipt_date >= current_start,
                Receipt.receipt_date < current_end,
                Receipt.processing_state == "completed",
            )
            .first()
        )

        current_total = Decimal(str(current_data[0] or 0))
        receipt_count = current_data[1] or 0

        # Previous month spending
        previous_total = (
            db.query(
                func.coalesce(
                    func.sum(Receipt.total),
                    0,
                )
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.currency_code == currency,
                Receipt.receipt_date >= previous_start,
                Receipt.receipt_date < previous_end,
                Receipt.processing_state == "completed",
            )
            .scalar()
        )

        previous_total = Decimal(str(previous_total or 0))

        percentage = DashboardService._percentage_change(
            current_total,
            previous_total,
        )

        # Category spending: use the receipt-level category when present,
        # otherwise fall back to the receipt's item-level categories.
        category_rows = (
            db.query(
                Category.id,
                Category.name,
                func.sum(Receipt.total).label("amount"),
            )
            .join(
                Receipt,
                Receipt.category_id == Category.id,
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.currency_code == currency,
                Receipt.receipt_date >= current_start,
                Receipt.receipt_date < current_end,
                Receipt.processing_state == "completed",
            )
            .group_by(Category.id, Category.name)
            .all()
        )

        category_amounts = {}

        for row in category_rows:
            category_amounts[str(row.id)] = {
                "category_id": str(row.id),
                "category_name": row.name,
                "amount": Decimal(str(row.amount or 0)),
            }

        item_category_rows = (
            db.query(
                Receipt.id.label("receipt_id"),
                Receipt.total.label("receipt_total"),
                Category.id,
                Category.name,
                func.sum(ReceiptItem.line_total).label("amount"),
            )
            .join(
                ReceiptItem,
                ReceiptItem.category_id == Category.id,
            )
            .join(
                Receipt,
                Receipt.id == ReceiptItem.receipt_id,
            )
            .filter(
                Receipt.user_id == user_id,
                ReceiptItem.user_id == user_id,
                Receipt.currency_code == currency,
                Receipt.receipt_date >= current_start,
                Receipt.receipt_date < current_end,
                Receipt.processing_state == "completed",
                Receipt.category_id.is_(None),
            )
            .group_by(
                Receipt.id,
                Receipt.total,
                Category.id,
                Category.name,
            )
            .all()
        )

        item_rows_by_receipt = {}

        for row in item_category_rows:
            item_rows_by_receipt.setdefault(
                row.receipt_id,
                {
                    "receipt_total": Decimal(str(row.receipt_total or 0)),
                    "rows": [],
                },
            )["rows"].append(row)

        for receipt_group in item_rows_by_receipt.values():
            items_total = sum(
                (Decimal(str(row.amount or 0)) for row in receipt_group["rows"]),
                Decimal("0"),
            )

            if items_total <= 0:
                allocated = [
                    (row, Decimal(str(row.amount or 0)))
                    for row in receipt_group["rows"]
                ]
            else:
                ratio = receipt_group["receipt_total"] / items_total
                allocated = [
                    (row, Decimal(str(row.amount or 0)) * ratio)
                    for row in receipt_group["rows"]
                ]

            for row, amount in allocated:
                key = str(row.id)

                if key in category_amounts:
                    category_amounts[key]["amount"] += amount
                else:
                    category_amounts[key] = {
                        "category_id": key,
                        "category_name": row.name,
                        "amount": amount,
                    }

        categories = []

        for entry in sorted(
            category_amounts.values(),
            key=lambda item: item["amount"],
            reverse=True,
        ):
            amount = entry["amount"]

            percentage_of_total = (
                float(amount / current_total * 100)
                if current_total > 0
                else 0
            )

            categories.append({
                "category_id": entry["category_id"],
                "category_name": entry["category_name"],
                "amount": float(amount),
                "percentage": round(
                    percentage_of_total,
                    2,
                ),
            })

        # Recent transactions
        recent_rows = (
            db.query(
                Receipt,
                Merchant.name.label("merchant_name"),
                Merchant.visits.label("merchant_visits"),
                Category.name.label("category_name"),
            )
            .outerjoin(
                Merchant,
                and_(
                    Receipt.merchant_id == Merchant.id,
                    Merchant.user_id == user_id,
                ),
            )
            .outerjoin(
                Category,
                Receipt.category_id == Category.id,
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.currency_code == currency,
                Receipt.processing_state == "completed",
            )
            .order_by(
                Receipt.receipt_date.desc(),
                Receipt.created_at.desc(),
            )
            .limit(5)
            .all()
        )

        recent_transactions = []

        for receipt, merchant_name, merchant_visits, category_name in recent_rows:

            recent_transactions.append({
                "id": str(receipt.id),
                "merchant_id": str(receipt.merchant_id) if receipt.merchant_id else None,
                "merchant_name": merchant_name,
                "merchant_visits": merchant_visits,
                "description": receipt.description,
                "receipt_date": receipt.receipt_date.isoformat(),
                "total": float(receipt.total),
                "currency_code": receipt.currency_code,
                "category_name": category_name,
            })

        return {
            "user": {
                "full_name": profile.full_name,
                "preferred_currency_code": currency,
            },
            "spending": {
                "current_month": float(current_total),
                "previous_month": float(previous_total),
                "percentage_change": percentage,
                "currency_code": currency,
                "receipt_count": receipt_count,
            },
            "categories": categories,
            "recent_transactions": recent_transactions,
        }