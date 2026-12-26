
from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


# -----------------------------
# Transaction item responses
# -----------------------------

class TransactionItemResponse(BaseModel):
    id: UUID
    product_id: Optional[UUID] = None
    category_id: Optional[UUID] = None
    category_name: Optional[str] = None

    raw_name: str
    normalized_name: str
    quantity: Decimal
    unit: Optional[str] = None
    unit_price: Optional[Decimal] = None
    line_total: Decimal

    model_config = ConfigDict(from_attributes=True)


# -----------------------------
# Transaction list response
# -----------------------------

class TransactionListItem(BaseModel):
    id: UUID
    merchant_id: Optional[UUID] = None
    merchant_name: Optional[str] = None
    merchant_visits: Optional[int] = None
    description: Optional[str] = None
    category_id: Optional[UUID] = None
    category_name: Optional[str] = None

    receipt_date: date
    total: Decimal
    currency_code: str
    source: str
    processing_state: str
    created_at: datetime


class TransactionListResponse(BaseModel):
    items: list[TransactionListItem]
    total: int
    page: int
    page_size: int
    total_pages: int


# -----------------------------
# Transaction detail response
# -----------------------------

class TransactionDetailResponse(BaseModel):
    id: UUID
    merchant_id: Optional[UUID] = None
    merchant_name: Optional[str] = None
    merchant_visits: Optional[int] = None

    category_id: Optional[UUID] = None
    category_name: Optional[str] = None

    description: Optional[str] = None
    receipt_date: date

    subtotal: Optional[Decimal] = None
    discount: Decimal
    tax: Decimal
    total: Decimal
    currency_code: str

    source: str
    processing_state: str
    ocr_confidence: Optional[Decimal] = None
    ocr_text: Optional[str] = None

    notes: Optional[str] = None
    reviewed_at: Optional[datetime] = None

    items: list[TransactionItemResponse]

    created_at: datetime
    updated_at: datetime


# -----------------------------
# Item update request
# -----------------------------

class TransactionItemUpdate(BaseModel):
    id: Optional[UUID] = None

    raw_name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    normalized_name: Optional[str] = Field(default=None, max_length=255)

    quantity: Optional[Decimal] = Field(default=None, gt=0)
    unit: Optional[str] = Field(default=None, max_length=30)
    unit_price: Optional[Decimal] = Field(default=None, ge=0)
    line_total: Optional[Decimal] = Field(default=None, ge=0)

    category_id: Optional[UUID] = None
    product_id: Optional[UUID] = None


# -----------------------------
# Transaction update request
# -----------------------------

class TransactionUpdate(BaseModel):
    merchant_id: Optional[UUID] = None
    merchant_name: Optional[str] = Field(default=None, max_length=200)
    category_id: Optional[UUID] = None
    description: Optional[str] = Field(default=None, max_length=255)

    receipt_date: Optional[date] = None

    subtotal: Optional[Decimal] = Field(default=None, ge=0)
    discount: Optional[Decimal] = Field(default=None, ge=0)
    tax: Optional[Decimal] = Field(default=None, ge=0)
    total: Optional[Decimal] = Field(default=None, ge=0)

    currency_code: Optional[str] = Field(default=None, min_length=3, max_length=3)
    notes: Optional[str] = None

    items: Optional[list[TransactionItemUpdate]] = None
    delete_item_ids: list[UUID] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_item_changes(self):
        item_ids = [item.id for item in self.items or [] if item.id]
        if len(item_ids) != len(set(item_ids)):
            raise ValueError("Duplicate receipt item IDs are not allowed")

        if set(item_ids).intersection(self.delete_item_ids):
            raise ValueError("An item cannot be updated and deleted together")

        return self


class TransactionDeleteResponse(BaseModel):
    message: str
    transaction_id: UUID
