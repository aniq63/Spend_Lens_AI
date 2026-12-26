
from uuid import UUID
from datetime import date
from decimal import Decimal
from typing import Optional, Literal

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
)
from sqlalchemy.orm import Session

from api.database.connection import get_db
from api.routes.auth import get_current_user

from api.schemas.transaction import (
    TransactionListResponse,
    TransactionDetailResponse,
    TransactionUpdate,
    TransactionDeleteResponse,
)

from api.services.transaction_service import TransactionService
from api.utilis.logging import logger


router = APIRouter(
    prefix="/transactions",
    tags=["Transactions"],
)


def get_user_id(current_user) -> UUID:
    user_id = (
        current_user.get("id")
        if isinstance(current_user, dict)
        else getattr(current_user, "id", None)
    )

    try:
        return UUID(str(user_id))
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=401,
            detail="Invalid authenticated user",
        )


@router.get(
    "/",
    response_model=TransactionListResponse,
)
def list_transactions(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),

    search: Optional[str] = Query(None, max_length=255),

    start_date: Optional[date] = None,
    end_date: Optional[date] = None,

    category_id: Optional[UUID] = None,
    merchant_id: Optional[UUID] = None,

    min_amount: Optional[Decimal] = Query(None, ge=0),
    max_amount: Optional[Decimal] = Query(None, ge=0),

    currency_code: Optional[str] = Query(None, min_length=3, max_length=3),

    sort_by: Literal[
        "newest",
        "oldest",
        "highest",
        "lowest",
    ] = "newest",

    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    if start_date and end_date and start_date > end_date:
        raise HTTPException(
            status_code=400,
            detail="start_date cannot be after end_date",
        )

    if (
        min_amount is not None
        and max_amount is not None
        and min_amount > max_amount
    ):
        raise HTTPException(
            status_code=400,
            detail="min_amount cannot exceed max_amount",
        )

    try:
        return TransactionService.list_transactions(
            db=db,
            user_id=user_id,
            page=page,
            page_size=page_size,
            search=search,
            start_date=start_date,
            end_date=end_date,
            category_id=category_id,
            merchant_id=merchant_id,
            min_amount=min_amount,
            max_amount=max_amount,
            currency_code=currency_code,
            sort_by=sort_by,
        )

    except Exception:
        logger.exception(
            "Unable to list transactions for user %s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve transactions",
        )


@router.get(
    "/{transaction_id}",
    response_model=TransactionDetailResponse,
)
def get_transaction(
    transaction_id: UUID,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    try:
        transaction = TransactionService.get_transaction(
            db,
            user_id,
            transaction_id,
        )

        if not transaction:
            raise HTTPException(
                status_code=404,
                detail="Transaction not found",
            )

        return transaction

    except HTTPException:
        raise

    except Exception:
        logger.exception(
            "Unable to retrieve transaction %s",
            transaction_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve transaction",
        )


@router.patch(
    "/{transaction_id}",
    response_model=TransactionDetailResponse,
)
def update_transaction(
    transaction_id: UUID,
    payload: TransactionUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    try:
        updated = TransactionService.update_transaction(
            db=db,
            user_id=user_id,
            transaction_id=transaction_id,
            payload=payload.model_dump(exclude_unset=True),
        )

        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Transaction not found",
            )

        return updated

    except HTTPException:
        raise

    except ValueError as exc:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        )

    except Exception:
        db.rollback()

        logger.exception(
            "Unable to update transaction %s",
            transaction_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to update transaction",
        )


@router.delete(
    "/{transaction_id}",
    response_model=TransactionDeleteResponse,
)
def delete_transaction(
    transaction_id: UUID,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    try:
        deleted = TransactionService.delete_transaction(
            db,
            user_id,
            transaction_id,
        )

        if not deleted:
            raise HTTPException(
                status_code=404,
                detail="Transaction not found",
            )

        return {
            "message": "Transaction deleted successfully",
            "transaction_id": transaction_id,
        }

    except HTTPException:
        raise

    except Exception:
        db.rollback()

        logger.exception(
            "Unable to delete transaction %s",
            transaction_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to delete transaction",
        )
