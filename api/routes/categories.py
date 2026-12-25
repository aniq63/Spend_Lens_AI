
import sys
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from api.database.connection import get_db
from api.database.models import Category, UserCategory
from api.routes.auth import get_current_user
from api.schemas.category import (
    CategoryResponse,
    CategorySelectionRequest,
    CategorySelectionResponse,
)
from api.utilis.exception import MyException
from api.utilis.logging import logger


router = APIRouter(
    prefix="/categories",
    tags=["Categories"]
)


@router.get("/", response_model=list[CategoryResponse])
def get_categories(
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get system and user-owned categories, including selection status."""

    try:
        user_id = UUID(current_user["id"])

        categories = (
            db.query(Category)
            .filter(
                or_(
                    Category.is_system.is_(True),
                    Category.user_id == user_id,
                )
            )
            .order_by(Category.name.asc())
            .all()
        )

        selected_ids = {
            row.category_id
            for row in db.query(UserCategory.category_id)
            .filter(UserCategory.user_id == user_id)
            .all()
        }

        return [
            CategoryResponse(
                id=category.id,
                name=category.name,
                icon=category.icon,
                colour=category.colour,
                is_system=category.is_system,
                is_selected=category.id in selected_ids,
            )
            for category in categories
        ]

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception("Failed to retrieve categories.")

        raise MyException(
            "Unable to retrieve categories.",
            sys
        ) from exc


@router.put(
    "/selection",
    response_model=CategorySelectionResponse,
)
def save_category_selection(
    request: CategorySelectionRequest,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Replace the user's selected categories with the submitted selection."""

    try:
        user_id = UUID(current_user["id"])

        requested_ids = set(request.category_ids)

        if len(requested_ids) != len(request.category_ids):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Duplicate category IDs are not allowed.",
            )

        valid_categories = (
            db.query(Category)
            .filter(
                Category.id.in_(requested_ids),
                or_(
                    Category.is_system.is_(True),
                    Category.user_id == user_id,
                ),
            )
            .all()
        )

        if len(valid_categories) != len(requested_ids):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="One or more categories are invalid or unavailable.",
            )

        # Replace the previous selection.
        db.query(UserCategory).filter(
            UserCategory.user_id == user_id
        ).delete(synchronize_session=False)

        db.add_all([
            UserCategory(
                user_id=user_id,
                category_id=category.id,
            )
            for category in valid_categories
        ])

        db.commit()

        logger.info(
            "Category selection saved: user_id=%s count=%s",
            user_id,
            len(valid_categories),
        )

        return CategorySelectionResponse(
            message="Category selection saved successfully.",
            selected_category_ids=[
                category.id for category in valid_categories
            ],
        )

    except HTTPException:
        db.rollback()
        raise

    except Exception as exc:
        db.rollback()
        logger.exception("Failed to save category selection.")

        raise MyException(
            "Unable to save category selection.",
            sys
        ) from exc
