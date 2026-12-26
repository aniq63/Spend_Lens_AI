
import re
from decimal import Decimal

from sqlalchemy import or_
from sqlalchemy.orm import Session

from api.database.models import (
    Category,
    Merchant,
    Product,
    ProductAlias,
    Receipt,
    ReceiptItem,
)

from api.utilis.logging import logger


def normalize_name(value: str) -> str:
    value = value.lower().strip()
    value = re.sub(r"[^a-z0-9\s]", " ", value)
    value = re.sub(r"\s+", " ", value)
    return value


class ReceiptService:

    @staticmethod
    def get_user_categories(
        db: Session,
        user_id,
    ) -> list[Category]:

        return (
            db.query(Category)
            .filter(
                or_(
                    Category.user_id.is_(None),
                    Category.user_id == user_id,
                )
            )
            .order_by(Category.name.asc())
            .all()
        )

    @staticmethod
    def _get_category_map(
        db: Session,
        user_id,
    ) -> dict[str, Category]:

        categories = ReceiptService.get_user_categories(
            db,
            user_id,
        )

        # Prefer a user-owned category if a name is duplicated.
        categories.sort(
            key=lambda category: category.user_id is None
        )

        return {
            normalize_name(category.name): category
            for category in categories
        }

    @staticmethod
    def _get_or_create_merchant(
        db: Session,
        user_id,
        merchant_name: str | None,
    ):

        if not merchant_name or not merchant_name.strip():
            return None

        normalized = normalize_name(merchant_name)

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
            name=merchant_name.strip(),
            normalized_name=normalized,
        )

        db.add(merchant)
        db.flush()

        return merchant

    @staticmethod
    def _get_or_create_product(
        db: Session,
        user_id,
        item_data,
        category: Category,
    ):

        raw_name = item_data.raw_name.strip()
        normalized = normalize_name(item_data.normalized_name)

        # Direct product match.
        product = (
            db.query(Product)
            .filter(
                Product.user_id == user_id,
                Product.normalized_name == normalized,
            )
            .first()
        )

        # Search alternative product names.
        if not product:

            alias = (
                db.query(ProductAlias)
                .filter(
                    ProductAlias.user_id == user_id,
                    ProductAlias.normalized_alias == normalized,
                )
                .first()
            )

            if alias:
                product = (
                    db.query(Product)
                    .filter(
                        Product.id == alias.product_id,
                        Product.user_id == user_id,
                    )
                    .first()
                )

        # Create a new product if no match exists.
        if not product:

            product = Product(
                user_id=user_id,
                category_id=category.id,
                name=raw_name,
                normalized_name=normalized,
                default_unit=item_data.unit,
            )

            db.add(product)
            db.flush()

        else:
            # Do not overwrite an existing category unnecessarily.
            if product.category_id is None:
                product.category_id = category.id

            if product.default_unit is None and item_data.unit:
                product.default_unit = item_data.unit

        # Save alternative name if it differs from product identity.
        raw_normalized = normalize_name(raw_name)

        if raw_normalized and raw_normalized != product.normalized_name:

            existing_alias = (
                db.query(ProductAlias)
                .filter(
                    ProductAlias.user_id == user_id,
                    ProductAlias.normalized_alias == raw_normalized,
                )
                .first()
            )

            if not existing_alias:
                db.add(
                    ProductAlias(
                        user_id=user_id,
                        product_id=product.id,
                        alias_name=raw_name,
                        normalized_alias=raw_normalized,
                    )
                )

        return product

    @staticmethod
    def save_receipt(
        db: Session,
        user_id,
        receipt_data,
    ) -> Receipt:

        try:
            category_map = ReceiptService._get_category_map(
                db,
                user_id,
            )

            if not category_map:
                raise ValueError("No categories are configured for this user")

            # Resolve merchant.
            merchant = ReceiptService._get_or_create_merchant(
                db,
                user_id,
                receipt_data.merchant_name,
            )

            # Resolve receipt category, if supplied.
            receipt_category = None

            if receipt_data.receipt_category:
                receipt_category = category_map.get(
                    normalize_name(receipt_data.receipt_category)
                )

                if not receipt_category:
                    raise ValueError(
                        "Invalid receipt category for this user"
                    )

            # Create receipt.
            receipt = Receipt(
                user_id=user_id,
                merchant_id=merchant.id if merchant else None,
                category_id=(
                    receipt_category.id if receipt_category else None
                ),
                description=receipt_data.merchant_name,
                ocr_text=receipt_data.ocr_text,
                ocr_confidence=receipt_data.ocr_confidence,
                receipt_date=receipt_data.receipt_date,
                subtotal=receipt_data.subtotal,
                discount=receipt_data.discount,
                tax=receipt_data.tax,
                total=receipt_data.total,
                currency_code=receipt_data.currency_code,
                payment_method=receipt_data.payment_method,
                source=receipt_data.source,
                processing_state="completed",
                reviewed_at=__import__("datetime").datetime.now(
                    __import__("datetime").timezone.utc
                ),
            )

            db.add(receipt)
            db.flush()

            item_category_ids = set()

            # Save products and receipt items.
            for item_data in receipt_data.items:

                category = category_map.get(
                    normalize_name(item_data.category_name)
                )

                if not category:
                    raise ValueError(
                        f"Invalid product category: {item_data.category_name}"
                    )

                product = ReceiptService._get_or_create_product(
                    db,
                    user_id,
                    item_data,
                    category,
                )

                item = ReceiptItem(
                    receipt_id=receipt.id,
                    user_id=user_id,
                    category_id=category.id,
                    product_id=product.id,
                    raw_name=item_data.raw_name,
                    normalized_name=normalize_name(
                        item_data.normalized_name
                    ),
                    quantity=item_data.quantity,
                    unit=item_data.unit,
                    unit_price=item_data.unit_price,
                    line_total=item_data.line_total,
                )

                db.add(item)
                item_category_ids.add(category.id)

            # If the receipt has no explicitly selected category,
            # use one only when all its products share that category.
            if receipt.category_id is None and len(item_category_ids) == 1:
                receipt.category_id = next(iter(item_category_ids))

            db.commit()
            db.refresh(receipt)

            logger.info(
                "Receipt saved. Receipt ID: %s, User ID: %s",
                receipt.id,
                user_id,
            )

            return receipt

        except Exception:
            db.rollback()
            logger.exception("Failed to save receipt")
            raise
