
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from api.database.connection import get_db
from api.routes.auth import get_current_user
from api.schemas.notification import (
    NotificationListResponse,
    NotificationResponse,
    NotificationUnreadCountResponse,
)
from api.services.notification_service import NotificationService


router = APIRouter(
    prefix="/notifications",
    tags=["Notifications"],
)


def authenticated_user_id(current_user) -> UUID:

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
    response_model=NotificationListResponse,
)
def list_notifications(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    unread_only: bool = False,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    return NotificationService.get_notifications(
        db,
        user_id,
        limit,
        offset,
        unread_only,
    )


@router.get(
    "/unread-count",
    response_model=NotificationUnreadCountResponse,
)
def unread_count(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    return {
        "unread_count": NotificationService.get_unread_count(
            db,
            user_id,
        )
    }


@router.patch(
    "/{notification_id}/read",
    response_model=NotificationResponse,
)
def mark_notification_read(
    notification_id: UUID,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    notification = NotificationService.mark_as_read(
        db,
        user_id,
        notification_id,
    )

    if not notification:
        raise HTTPException(
            status_code=404,
            detail="Notification not found",
        )

    return notification


@router.patch("/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    count = NotificationService.mark_all_as_read(
        db,
        user_id,
    )

    return {
        "message": "Notifications marked as read",
        "updated_count": count,
    }


@router.delete("/{notification_id}", status_code=204)
def delete_notification(
    notification_id: UUID,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    deleted = NotificationService.delete_notification(
        db,
        user_id,
        notification_id,
    )

    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Notification not found",
        )

    return Response(status_code=204)
