
from datetime import date
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel


class AnalyticsPeriod(BaseModel):
    year: int
    month: int
    start_date: date
    end_date: date
    currency_code: str


class MonthComparison(BaseModel):
    category_name: Optional[str] = None
    current_amount: Decimal
    previous_amount: Decimal
    percentage_change: Optional[Decimal] = None
    direction: str
    message: str


class CategoryBreakdownItem(BaseModel):
    category_id: Optional[str] = None
    category_name: str
    amount: Decimal
    percentage: Decimal


class CategoryBreakdown(BaseModel):
    total_spending: Decimal
    categories: list[CategoryBreakdownItem]


class MonthlyTrendItem(BaseModel):
    year: int
    month: int
    label: str
    total_spending: Decimal


class SpendingTrend(BaseModel):
    months: list[MonthlyTrendItem]
    average_monthly_spending: Decimal
    total_spending: Decimal


class TopMerchant(BaseModel):
    merchant_id: str
    merchant_name: str
    visits: int
    all_time_visits: int
    total_spending: Decimal
    average_spending: Decimal


class AnalyticsResponse(BaseModel):
    period: AnalyticsPeriod
    month_comparison: MonthComparison
    category_breakdown: CategoryBreakdown
    spending_trend: SpendingTrend
    top_merchants: list[TopMerchant]
