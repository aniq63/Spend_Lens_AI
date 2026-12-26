from pydantic import BaseModel
from typing import Optional


class DashboardUser(BaseModel):
    full_name: Optional[str] = None
    preferred_currency_code: str


class DashboardSpending(BaseModel):
    current_month: float
    previous_month: float
    percentage_change: float
    currency_code: str
    receipt_count: int


class DashboardCategory(BaseModel):
    category_id: Optional[str] = None
    category_name: str
    amount: float
    percentage: float


class DashboardRecentTransaction(BaseModel):
    id: str
    merchant_id: Optional[str] = None
    merchant_name: Optional[str] = None
    merchant_visits: Optional[int] = None
    description: Optional[str] = None
    receipt_date: str
    total: float
    currency_code: str
    category_name: Optional[str] = None


class DashboardResponse(BaseModel):
    user: DashboardUser
    spending: DashboardSpending
    categories: list[DashboardCategory]
    recent_transactions: list[DashboardRecentTransaction]