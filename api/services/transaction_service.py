import re
from math import ceil
from decimal import Decimal
from uuid import UUID

from sqlalchemy import or_, and_, func, exists
from sqlalchemy.orm import Session

from api.database.models import (
    Receipt,
    ReceiptItem,
    Merchant,
    Category,
    Product,
)


class TransactionService:

    @staticmethod
    def _normalize_name(name: str) -> str:
        return re.sub(r"\s+", " ", name.strip().lower())

    @staticmethod
    def _validate_category(
        db: Session,
        user_id: UUID,
        category_id: UUID | None,
    ):
        if category_id is None:
            return

        category = (
            db.query(Category)
            .filter(
                Category.id == category_id,
                or_(
                    Category.user_id == user_id,
                    Category.is_system.is_(True),
                ),
            )
            .first()
        )

        if not category:
            raise ValueError("Category not found or access denied")

    @staticmethod
    def _get_or_create_merchant(
        db: Session,
        user_id: UUID,
        merchant_name: str | None,
    ):
        if not merchant_name or not merchant_name.strip():
            return None

        name = re.sub(r"\s+", " ", merchant_name.strip())
        normalized = TransactionService._normalize_name(name)

        merchant = (
            db.query(Merchant)
            .filter(
                Merchant.user_id == user_id,
                Merchant.normalized_name == normalized,
            )
            .first()
        )

        if merchant:
            return merchant

        merchant = Merchant(
            user_id=user_id,
            name=name,
            normalized_name=normalized,
        )

        db.add(merchant)
        db.flush()

        return merchant

    @staticmethod
    def _validate_merchant(
        db: Session,
        user_id: UUID,
        merchant_id: UUID | None,
    ):
        if merchant_id is None:
            return

        merchant = (
            db.query(Merchant)
            .filter(
                Merchant.id == merchant_id,
                Merchant.user_id == user_id,
            )
            .first()
        )

        if not merchant:
            raise ValueError("Merchant not found or access denied")

    @staticmethod
    def _validate_product(
        db: Session,
        user_id: UUID,
        product_id: UUID | None,
    ):
        if product_id is None:
            return

        product = (
            db.query(Product)
            .filter(
                Product.id == product_id,
                Product.user_id == user_id,
            )
            .first()
        )

        if not product:
            raise ValueError("Product not found or access denied")

    @staticmethod
    def list_transactions(
        db: Session,
        user_id: UUID,
        page: int = 1,
        page_size: int = 20,
        search: str | None = None,
        start_date=None,
        end_date=None,
        category_id: UUID | None = None,
        merchant_id: UUID | None = None,
        min_amount: Decimal | None = None,
        max_amount: Decimal | None = None,
        currency_code: str | None = None,
        sort_by: str = "newest",
    ):

        query = (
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
            .filter(Receipt.user_id == user_id)
        )

        if start_date:
            query = query.filter(
                Receipt.receipt_date >= start_date
            )

        if end_date:
            query = query.filter(
                Receipt.receipt_date <= end_date
            )

        if category_id:
            item_category_exists = exists().where(
                and_(
                    ReceiptItem.receipt_id == Receipt.id,
                    ReceiptItem.user_id == user_id,
                    ReceiptItem.category_id == category_id,
                )
            )

            query = query.filter(
                or_(
                    Receipt.category_id == category_id,
                    item_category_exists,
                )
            )

        if merchant_id:
            query = query.filter(
                Receipt.merchant_id == merchant_id
            )

        if min_amount is not None:
            query = query.filter(
                Receipt.total >= min_amount
            )

        if max_amount is not None:
            query = query.filter(
                Receipt.total <= max_amount
            )

        if currency_code:
            query = query.filter(
                Receipt.currency_code == currency_code.upper()
            )

        if search and search.strip():
            term = f"%{search.strip()}%"

            item_exists = exists().where(
                and_(
                    ReceiptItem.receipt_id == Receipt.id,
                    ReceiptItem.user_id == user_id,
                    or_(
                        ReceiptItem.raw_name.ilike(term),
                        ReceiptItem.normalized_name.ilike(term),
                    ),
                )
            )

            query = query.filter(
                or_(
                    Merchant.name.ilike(term),
                    Receipt.description.ilike(term),
                    Receipt.notes.ilike(term),
                    item_exists,
                )
            )

        total = query.with_entities(
            func.count(Receipt.id)
        ).scalar() or 0

        sort_options = {
            "newest": (
                Receipt.receipt_date.desc(),
                Receipt.created_at.desc(),
            ),
            "oldest": (
                Receipt.receipt_date.asc(),
                Receipt.created_at.asc(),
            ),
            "highest": (
                Receipt.total.desc(),
                Receipt.receipt_date.desc(),
            ),
            "lowest": (
                Receipt.total.asc(),
                Receipt.receipt_date.desc(),
            ),
        }

        query = query.order_by(
            *sort_options[sort_by]
        )

        offset = (page - 1) * page_size

        rows = (
            query
            .offset(offset)
            .limit(page_size)
            .all()
        )

        items = []

        for receipt, merchant_name, merchant_visits, category_name in rows:
            items.append({
                "id": receipt.id,
                "merchant_id": receipt.merchant_id,
                "merchant_name": merchant_name,
                "merchant_visits": merchant_visits,
                "description": receipt.description,
                "category_id": receipt.category_id,
                "category_name": category_name,
                "receipt_date": receipt.receipt_date,
                "total": receipt.total,
                "currency_code": receipt.currency_code,
                "source": receipt.source,
                "processing_state": receipt.processing_state,
                "created_at": receipt.created_at,
            })

        return {
            "items": items,
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": ceil(total / page_size) if total else 0,
        }

    @staticmethod
    def get_transaction(
        db: Session,
        user_id: UUID,
        transaction_id: UUID,
    ):

        result = (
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
                Receipt.id == transaction_id,
                Receipt.user_id == user_id,
            )
            .first()
        )

        if not result:
            return None

        receipt, merchant_name, merchant_visits, category_name = result

        item_rows = (
            db.query(
                ReceiptItem,
                Category.name.label("category_name"),
            )
            .outerjoin(
                Category,
                ReceiptItem.category_id == Category.id,
            )
            .filter(
                ReceiptItem.receipt_id == receipt.id,
                ReceiptItem.user_id == user_id,
            )
            .order_by(ReceiptItem.created_at.asc())
            .all()
        )

        items = []

        for item, item_category_name in item_rows:
            items.append({
                "id": item.id,
                "product_id": item.product_id,
                "category_id": item.category_id,
                "category_name": item_category_name,
                "raw_name": item.raw_name,
                "normalized_name": item.normalized_name,
                "quantity": item.quantity,
                "unit": item.unit,
                "unit_price": item.unit_price,
                "line_total": item.line_total,
            })

        return {
            "id": receipt.id,
            "merchant_id": receipt.merchant_id,
            "merchant_name": merchant_name,
            "merchant_visits": merchant_visits,
            "category_id": receipt.category_id,
            "category_name": category_name,
            "description": receipt.description,
            "receipt_date": receipt.receipt_date,
            "subtotal": receipt.subtotal,
            "discount": receipt.discount,
            "tax": receipt.tax,
            "total": receipt.total,
            "currency_code": receipt.currency_code,
            "source": receipt.source,
            "processing_state": receipt.processing_state,
            "ocr_confidence": receipt.ocr_confidence,
            "ocr_text": receipt.ocr_text,
            "notes": receipt.notes,
            "reviewed_at": receipt.reviewed_at,
            "items": items,
            "created_at": receipt.created_at,
            "updated_at": receipt.updated_at,
        }

    @staticmethod
    def update_transaction(
        db: Session,
        user_id: UUID,
        transaction_id: UUID,
        payload: dict,
    ):

        receipt = (
            db.query(Receipt)
            .filter(
                Receipt.id == transaction_id,
                Receipt.user_id == user_id,
            )
            .with_for_update()
            .first()
        )

        if not receipt:
            return None

        merchant_id_was_provided = "merchant_id" in payload
        merchant_id = payload.pop("merchant_id", None)
        merchant_was_provided = "merchant_name" in payload
        merchant_name = payload.pop("merchant_name", None)

        # This flag is determined from the original request keys.
        # The route passes only explicitly supplied fields.
        if merchant_id_was_provided and merchant_was_provided:
            raise ValueError("Provide either merchant_id or merchant_name")

        if merchant_id_was_provided:
            TransactionService._validate_merchant(
                db,
                user_id,
                merchant_id,
            )
            receipt.merchant_id = merchant_id

        elif merchant_was_provided:
            merchant = TransactionService._get_or_create_merchant(
                db,
                user_id,
                merchant_name,
            )
            receipt.merchant_id = merchant.id if merchant else None

        if "category_id" in payload:
            TransactionService._validate_category(
                db,
                user_id,
                payload["category_id"],
            )

        allowed_fields = {
            "category_id",
            "description",
            "receipt_date",
            "subtotal",
            "discount",
            "tax",
            "total",
            "currency_code",
            "notes",
        }

        for field, value in payload.items():
            if field in allowed_fields:
                if field == "currency_code" and value is not None:
                    value = value.upper()
                setattr(receipt, field, value)

        # Update or add receipt items.
        item_updates = payload.get("items") or []
        delete_item_ids = payload.get("delete_item_ids") or []

        if delete_item_ids:
            existing_to_delete = (
                db.query(ReceiptItem)
                .filter(
                    ReceiptItem.id.in_(delete_item_ids),
                    ReceiptItem.receipt_id == receipt.id,
                    ReceiptItem.user_id == user_id,
                )
                .all()
            )

            if len(existing_to_delete) != len(set(delete_item_ids)):
                raise ValueError(
                    "One or more items to delete do not belong to this transaction"
                )

            for item in existing_to_delete:
                db.delete(item)

        for item_data in item_updates:
            item_data = dict(item_data)
            item_id = item_data.pop("id", None)

            if item_id:
                item = (
                    db.query(ReceiptItem)
                    .filter(
                        ReceiptItem.id == item_id,
                        ReceiptItem.receipt_id == receipt.id,
                        ReceiptItem.user_id == user_id,
                    )
                    .with_for_update()
                    .first()
                )

                if not item:
                    raise ValueError(
                        "Receipt item not found in this transaction"
                    )
            else:
                required = {"raw_name", "quantity", "line_total"}
                if not required.issubset(item_data):
                    raise ValueError(
                        "New items require raw_name, quantity and line_total"
                    )

                raw_name = item_data["raw_name"].strip()
                if not raw_name:
                    raise ValueError("Item name cannot be empty")

                item_data.setdefault(
                    "normalized_name",
                    TransactionService._normalize_name(raw_name),
                )

                item = ReceiptItem(
                    receipt_id=receipt.id,
                    user_id=user_id,
                )
                db.add(item)

            if "category_id" in item_data:
                TransactionService._validate_category(
                    db,
                    user_id,
                    item_data["category_id"],
                )

            if "product_id" in item_data:
                TransactionService._validate_product(
                    db,
                    user_id,
                    item_data["product_id"],
                )

            for field, value in item_data.items():
                if field in {
                    "raw_name",
                    "normalized_name",
                    "quantity",
                    "unit",
                    "unit_price",
                    "line_total",
                    "category_id",
                    "product_id",
                }:
                    if field == "raw_name" and value is not None:
                        value = value.strip()
                        if not value:
                            raise ValueError("Item name cannot be empty")

                    if field == "normalized_name" and value is not None:
                        value = value.strip().lower()

                    setattr(item, field, value)

            if item_data.get("raw_name") and not item_data.get("normalized_name"):
                item.normalized_name = TransactionService._normalize_name(
                    item.raw_name
                )

        db.commit()
        db.refresh(receipt)

        return TransactionService.get_transaction(
            db,
            user_id,
            transaction_id,
        )

    @staticmethod
    def delete_transaction(
        db: Session,
        user_id: UUID,
        transaction_id: UUID,
    ):

        receipt = (
            db.query(Receipt)
            .filter(
                Receipt.id == transaction_id,
                Receipt.user_id == user_id,
            )
            .with_for_update()
            .first()
        )

        if not receipt:
            return False

        db.delete(receipt)
        db.commit()

        return True
