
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
        """
        Category allocation rules:

        1. If a receipt has a receipt-level category, allocate its full
           receipt total to that category.
        2. Otherwise allocate the receipt total across its categorized
           items, proportionally to item line totals, so tax/discount are
           included and category amounts sum to total spending.
        """

        amounts = {}

        def add_amount(category_id, category_name, amount: Decimal):
            key = str(category_id) if category_id else None

            if key not in amounts:
                amounts[key] = {
                    "category_id": key,
                    "category_name": category_name or "Uncategorized",
                    "amount": Decimal("0.00"),
                }

            amounts[key]["amount"] += amount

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
            )
            .group_by(Category.id, Category.name)
            .all()
        )

        for row in receipt_rows:
            add_amount(
                row.id,
                row.name,
                MonthlyReportService._money(row.amount),
            )

        item_rows = (
            db.query(
                Receipt.id.label("receipt_id"),
                Receipt.total.label("receipt_total"),
                ReceiptItem.category_id,
                Category.name,
                func.sum(ReceiptItem.line_total).label("amount"),
            )
            .select_from(ReceiptItem)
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
                Receipt.processing_state == "completed",
                Receipt.category_id.is_(None),
            )
            .group_by(
                Receipt.id,
                Receipt.total,
                ReceiptItem.category_id,
                Category.name,
            )
            .all()
        )

        rows_by_receipt = {}

        for row in item_rows:
            rows_by_receipt.setdefault(
                row.receipt_id,
                {
                    "receipt_total": MonthlyReportService._money(
                        row.receipt_total
                    ),
                    "rows": [],
                },
            )["rows"].append(row)

        for receipt_group in rows_by_receipt.values():
            items_total = sum(
                (
                    MonthlyReportService._money(row.amount)
                    for row in receipt_group["rows"]
                ),
                Decimal("0.00"),
            )

            ratio = (
                receipt_group["receipt_total"] / items_total
                if items_total > 0
                else Decimal("0")
            )

            for row in receipt_group["rows"]:
                allocated = MonthlyReportService._money(
                    MonthlyReportService._money(row.amount) * ratio
                )
                add_amount(row.category_id, row.name, allocated)

        return sorted(
            (
                {
                    **entry,
                    "amount": MonthlyReportService._money(entry["amount"]),
                }
                for entry in amounts.values()
            ),
            key=lambda entry: entry["amount"],
            reverse=True,
        )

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
            period = metrics.get("period") or {}
            period_label = (
                f"{period.get('month_name', '')} {period.get('year', '')}"
            ).strip()

            prompt = f"""
You are SpendLens AI, a personal finance report writer.

Write a clear and helpful monthly spending summary.

REPORT PERIOD: {period_label}

Use ONLY the financial metrics provided below.

METRICS:
{json.dumps(metrics, default=str, ensure_ascii=False)}

CALCULATED HIGHLIGHTS:
{json.dumps(highlights, default=str, ensure_ascii=False)}

RULES:
- Always refer to the report period exactly as stated above. Never invent or mention a different month or year.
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
            "period": {
                "year": year,
                "month": month,
                "month_name": calendar.month_name[month],
            },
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
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    @staticmethod
    def _latest_activity(
        db: Session,
        user_id: UUID,
        start: date,
        end: date,
    ) -> datetime | None:

        receipt_times = (
            db.query(
                func.max(Receipt.updated_at),
                func.max(Receipt.created_at),
            )
            .filter(
                Receipt.user_id == user_id,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
            )
            .first()
        )

        item_times = (
            db.query(
                func.max(ReceiptItem.updated_at),
                func.max(ReceiptItem.created_at),
            )
            .select_from(ReceiptItem)
            .join(
                Receipt,
                Receipt.id == ReceiptItem.receipt_id,
            )
            .filter(
                Receipt.user_id == user_id,
                ReceiptItem.user_id == user_id,
                Receipt.receipt_date >= start,
                Receipt.receipt_date < end,
            )
            .first()
        )

        candidates = [
            value
            for pair in (receipt_times, item_times)
            if pair
            for value in pair
            if value is not None
        ]

        return max(candidates) if candidates else None

    @staticmethod
    def _is_report_stale(
        db: Session,
        report: MonthlyReport,
        user_id: UUID,
        year: int,
        month: int,
    ) -> bool:

        if report.status != "completed" or report.generated_at is None:
            return True

        currency = MonthlyReportService._get_preferred_currency(
            db,
            user_id,
        )
        metrics = report.metrics or {}
        period = metrics.get("period") or {}

        if metrics.get("currency") != currency:
            return True

        if period.get("year") != year or period.get("month") != month:
            return True

        start, end = MonthlyReportService._month_dates(year, month)

        current = MonthlyReportService._spending_by_currency(
            db,
            user_id,
            start,
            end,
        ).get(
            currency,
            {"total": Decimal("0.00"), "receipt_count": 0},
        )

        if (
            MonthlyReportService._money(current["total"])
            != MonthlyReportService._money(report.total_spending)
            or current["receipt_count"] != report.transaction_count
        ):
            return True

        previous_start = (
            date(year - 1, 12, 1)
            if month == 1
            else date(year, month - 1, 1)
        )
        previous_end = start

        previous = MonthlyReportService._spending_by_currency(
            db,
            user_id,
            previous_start,
            previous_end,
        ).get(
            currency,
            {"total": Decimal("0.00"), "receipt_count": 0},
        )

        if (
            MonthlyReportService._money(previous["total"])
            != MonthlyReportService._money(
                report.previous_month_spending
            )
            or previous["receipt_count"]
            != metrics.get("previous_month_receipt_count", 0)
        ):
            return True

        latest = MonthlyReportService._latest_activity(
            db,
            user_id,
            start,
            end,
        )

        if latest is not None and (
            MonthlyReportService._as_utc(latest)
            > MonthlyReportService._as_utc(report.generated_at)
        ):
            return True

        return False

    @staticmethod
    def get_report(
        db: Session,
        user_id: UUID,
        year: int,
        month: int,
    ):

        report = (
            db.query(MonthlyReport)
            .filter(
                MonthlyReport.user_id == user_id,
                MonthlyReport.year == year,
                MonthlyReport.month == month,
            )
            .first()
        )

        if report is None:
            return None

        try:
            if MonthlyReportService._is_report_stale(
                db,
                report,
                user_id,
                year,
                month,
            ):
                logger.info(
                    "Monthly report %s-%s is stale for user %s; regenerating",
                    year,
                    month,
                    user_id,
                )
                return MonthlyReportService.generate_report(
                    db,
                    user_id,
                    year,
                    month,
                )
        except Exception:
            db.rollback()
            logger.exception(
                "Failed to refresh stale monthly report for user %s",
                user_id,
            )
            return (
                db.query(MonthlyReport)
                .filter(
                    MonthlyReport.user_id == user_id,
                    MonthlyReport.year == year,
                    MonthlyReport.month == month,
                )
                .first()
            )

        return report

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
