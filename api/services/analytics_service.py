
import calendar

from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from uuid import UUID

from sqlalchemy import func, and_, or_
from sqlalchemy.orm import Session

from api.database.models import (
    Profile,
    Receipt,
    ReceiptItem,
    Category,
    Merchant,
)


ZERO = Decimal("0.00")
CENT = Decimal("0.01")


def money(value) -> Decimal:
    return Decimal(str(value or 0)).quantize(
        CENT,
        rounding=ROUND_HALF_UP,
    )


def month_start(year: int, month: int) -> date:
    return date(year, month, 1)


def next_month(year: int, month: int) -> date:
    if month == 12:
        return date(year + 1, 1, 1)

    return date(year, month + 1, 1)


def previous_month(year: int, month: int) -> tuple[int, int]:
    if month == 1:
        return year - 1, 12

    return year, month - 1


def shift_month(year: int, month: int, offset: int) -> tuple[int, int]:
    index = year * 12 + month - 1 + offset
    return index // 12, index % 12 + 1


class AnalyticsService:

    @staticmethod
    def _get_profile(db: Session, user_id: UUID):
        profile = (
            db.query(Profile)
            .filter(Profile.id == user_id)
            .first()
        )

        if not profile:
            raise ValueError("User profile not found")

        return profile

    @staticmethod
    def _current_local_date(profile: Profile) -> date:
        timezone_name = profile.timezone or "UTC"

        try:
            timezone = ZoneInfo(timezone_name)
        except ZoneInfoNotFoundError:
            timezone = ZoneInfo("UTC")

        return datetime.now(timezone).date()

    @staticmethod
    def _validate_currency(currency_code: str):
        supported = {"USD", "GBP", "PKR", "EUR"}

        currency_code = currency_code.upper()

        if currency_code not in supported:
            raise ValueError("Unsupported currency code")

        return currency_code

    @staticmethod
    def _spending_total(
        db: Session,
        user_id: UUID,
        currency_code: str,
        start: date,
        end: date,
    ) -> Decimal:

        result = (
            db.query(
                func.coalesce(func.sum(Receipt.total), 0)
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.currency_code == currency_code,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
                Receipt.processing_state == "completed",
            )
            .scalar()
        )

        return money(result)

    @staticmethod
    def _category_amounts(
        db: Session,
        user_id: UUID,
        currency_code: str,
        start: date,
        end: date,
    ):
        """
        Category allocation rules:

        1. If a receipt has a receipt-level category,
           allocate its full receipt total to that category.

        2. If a receipt has no receipt-level category,
           use its categorized receipt items.

        This avoids counting receipt totals and item totals
        together for the same receipt.
        """

        amounts = {}

        # Receipt-level category allocation
        receipt_rows = (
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
                Receipt.currency_code == currency_code,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
                Receipt.processing_state == "completed",
                Receipt.category_id.isnot(None),
            )
            .group_by(Category.id, Category.name)
            .all()
        )

        for row in receipt_rows:
            amounts[row.id] = {
                "category_id": row.id,
                "category_name": row.name,
                "amount": money(row.amount),
            }

        # Item-level allocation for receipts without a receipt category.
        # Receipt totals include tax/discount, so item line totals are
        # scaled proportionally to the receipt total to keep category
        # amounts summing to total spending.
        item_rows = (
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
                Receipt.currency_code == currency_code,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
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

        rows_by_receipt = {}

        for row in item_rows:
            rows_by_receipt.setdefault(
                row.receipt_id,
                {
                    "receipt_total": Decimal(str(row.receipt_total or 0)),
                    "rows": [],
                },
            )["rows"].append(row)

        for receipt_group in rows_by_receipt.values():
            items_total = sum(
                (money(row.amount) for row in receipt_group["rows"]),
                ZERO,
            )

            if items_total <= 0:
                ratio = Decimal("1")
            else:
                ratio = receipt_group["receipt_total"] / items_total

            for row in receipt_group["rows"]:
                if row.id not in amounts:
                    amounts[row.id] = {
                        "category_id": row.id,
                        "category_name": row.name,
                        "amount": ZERO,
                    }

                amounts[row.id]["amount"] += money(
                    money(row.amount) * ratio
                )

        return sorted(
            amounts.values(),
            key=lambda item: item["amount"],
            reverse=True,
        )

    @staticmethod
    def _category_comparison(
        db: Session,
        user_id: UUID,
        currency_code: str,
        current_start: date,
        current_end: date,
        previous_start: date,
        previous_end: date,
    ):

        current = AnalyticsService._category_amounts(
            db, user_id, currency_code,
            current_start, current_end,
        )

        previous = AnalyticsService._category_amounts(
            db, user_id, currency_code,
            previous_start, previous_end,
        )

        current_map = {
            item["category_id"]: item
            for item in current
        }

        previous_map = {
            item["category_id"]: item
            for item in previous
        }

        candidates = []

        for category_id in set(current_map) | set(previous_map):
            current_item = current_map.get(category_id)
            previous_item = previous_map.get(category_id)

            current_amount = (
                current_item["amount"] if current_item else ZERO
            )

            previous_amount = (
                previous_item["amount"] if previous_item else ZERO
            )

            if previous_amount > 0:
                change = (
                    (current_amount - previous_amount)
                    / previous_amount
                    * Decimal("100")
                )
            else:
                change = None

            category_name = (
                current_item["category_name"]
                if current_item
                else previous_item["category_name"]
            )

            candidates.append({
                "category_name": category_name,
                "current_amount": current_amount,
                "previous_amount": previous_amount,
                "percentage_change": (
                    change.quantize(CENT, rounding=ROUND_HALF_UP)
                    if change is not None else None
                ),
                "direction": (
                    "increased"
                    if current_amount > previous_amount
                    else "decreased"
                    if current_amount < previous_amount
                    else "unchanged"
                ),
            })

        # Prefer the category with the largest positive
        # percentage increase. If none increased, show
        # the largest absolute spending change.
        increased = [
            item for item in candidates
            if item["percentage_change"] is not None
            and item["percentage_change"] > 0
        ]

        if increased:
            selected = max(
                increased,
                key=lambda item: item["percentage_change"],
            )
        elif candidates:
            selected = max(
                candidates,
                key=lambda item: abs(
                    item["current_amount"] - item["previous_amount"]
                ),
            )
        else:
            selected = None

        if selected is None:
            return {
                "category_name": None,
                "current_amount": ZERO,
                "previous_amount": ZERO,
                "percentage_change": None,
                "direction": "unchanged",
                "message": "Not enough spending data to compare categories yet.",
            }

        change = selected["percentage_change"]
        category = selected["category_name"]
        current_amount = selected["current_amount"]
        previous_amount = selected["previous_amount"]

        if change is None and current_amount > 0:
            message = (
                f"You started spending on {category} this month."
            )
        elif selected["direction"] == "increased":
            message = (
                f"{category} spending increased by "
                f"{change}% compared with last month."
            )
        elif selected["direction"] == "decreased":
            message = (
                f"{category} spending decreased by "
                f"{abs(change)}% compared with last month."
            )
        else:
            message = (
                f"{category} spending remained unchanged."
            )

        return {
            **selected,
            "message": message,
        }

    @staticmethod
    def _spending_trend(
        db: Session,
        user_id: UUID,
        currency_code: str,
        year: int,
        month: int,
    ):

        months = []

        for offset in range(-5, 1):
            item_year, item_month = shift_month(
                year, month, offset
            )

            start = month_start(item_year, item_month)
            end = next_month(item_year, item_month)

            total = AnalyticsService._spending_total(
                db,
                user_id,
                currency_code,
                start,
                end,
            )

            months.append({
                "year": item_year,
                "month": item_month,
                "label": calendar.month_abbr[item_month],
                "total_spending": total,
            })

        total_spending = sum(
            (item["total_spending"] for item in months),
            ZERO,
        )

        average = (
            money(total_spending / Decimal("6"))
        )

        return {
            "months": months,
            "average_monthly_spending": average,
            "total_spending": money(total_spending),
        }

    @staticmethod
    def _top_merchants(
        db: Session,
        user_id: UUID,
        currency_code: str,
        start: date,
        end: date,
        limit: int,
    ):

        rows = (
            db.query(
                Merchant.id,
                Merchant.name,
                Merchant.visits,
                func.count(Receipt.id).label("period_visits"),
                func.sum(Receipt.total).label("total_spending"),
            )
            .join(
                Receipt,
                Receipt.merchant_id == Merchant.id,
            )
            .filter(
                Merchant.user_id == user_id,
                Receipt.user_id == user_id,
                Receipt.currency_code == currency_code,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
                Receipt.processing_state == "completed",
            )
            .group_by(
                Merchant.id,
                Merchant.name,
                Merchant.visits,
            )
            .order_by(
                func.sum(Receipt.total).desc()
            )
            .limit(limit)
            .all()
        )

        result = []

        for row in rows:
            total = money(row.total_spending)
            visits = row.period_visits or 0

            average = (
                money(total / Decimal(visits))
                if visits else ZERO
            )

            result.append({
                "merchant_id": str(row.id),
                "merchant_name": row.name,
                "visits": visits,
                "all_time_visits": row.visits,
                "total_spending": total,
                "average_spending": average,
            })

        return result

    @staticmethod
    def get_analytics(
        db: Session,
        user_id: UUID,
        year: int | None = None,
        month: int | None = None,
        currency_code: str | None = None,
        merchant_limit: int = 5,
    ):

        profile = AnalyticsService._get_profile(
            db, user_id
        )

        today = AnalyticsService._current_local_date(
            profile
        )

        year = year or today.year
        month = month or today.month

        if not 1 <= month <= 12:
            raise ValueError("Month must be between 1 and 12")

        if year < 2000 or year > 2100:
            raise ValueError("Invalid year")

        currency = AnalyticsService._validate_currency(
            currency_code or profile.preferred_currency_code
        )

        current_start = month_start(year, month)
        current_end = next_month(year, month)

        previous_year, previous_month_number = previous_month(
            year, month
        )

        previous_start = month_start(
            previous_year, previous_month_number
        )
        previous_end = current_start

        total_spending = AnalyticsService._spending_total(
            db, user_id, currency,
            current_start, current_end,
        )

        previous_spending = AnalyticsService._spending_total(
            db, user_id, currency,
            previous_start, previous_end,
        )

        categories = AnalyticsService._category_amounts(
            db, user_id, currency,
            current_start, current_end,
        )

        category_items = []

        for item in categories:
            percentage = (
                item["amount"] / total_spending * Decimal("100")
                if total_spending > 0 else ZERO
            )

            category_items.append({
                "category_id": str(item["category_id"]),
                "category_name": item["category_name"],
                "amount": item["amount"],
                "percentage": percentage.quantize(
                    CENT, rounding=ROUND_HALF_UP
                ),
            })

        comparison = AnalyticsService._category_comparison(
            db,
            user_id,
            currency,
            current_start,
            current_end,
            previous_start,
            previous_end,
        )

        if previous_spending > 0:
            overall_change = (
                (total_spending - previous_spending)
                / previous_spending
                * Decimal("100")
            ).quantize(CENT, rounding=ROUND_HALF_UP)
        else:
            overall_change = None

        comparison["overall_percentage_change"] = overall_change

        trend = AnalyticsService._spending_trend(
            db,
            user_id,
            currency,
            year,
            month,
        )

        merchants = AnalyticsService._top_merchants(
            db,
            user_id,
            currency,
            current_start,
            current_end,
            merchant_limit,
        )

        return {
            "period": {
                "year": year,
                "month": month,
                "start_date": current_start,
                "end_date": date.fromordinal(
                    current_end.toordinal() - 1
                ),
                "currency_code": currency,
            },
            "month_comparison": comparison,
            "category_breakdown": {
                "total_spending": total_spending,
                "categories": category_items,
            },
            "spending_trend": trend,
            "top_merchants": merchants,
        }
