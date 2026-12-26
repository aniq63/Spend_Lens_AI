
from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class MonthlyReportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    year: int
    month: int
    period_start: date
    period_end: date

    total_spending: Decimal
    previous_month_spending: Optional[Decimal]
    percentage_change: Optional[Decimal]

    top_category_id: Optional[UUID]
    top_category_amount: Optional[Decimal]

    transaction_count: int
    biggest_expense: Decimal
    daily_average: Decimal

    ai_summary: Optional[str]
    metrics: dict
    highlights: list

    status: str
    generated_at: Optional[datetime]
    created_at: datetime
    updated_at: datetime


class MonthlyReportGenerateResponse(BaseModel):
    message: str
    report: MonthlyReportResponse
