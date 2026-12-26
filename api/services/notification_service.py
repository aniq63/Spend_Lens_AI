
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from api.database.models import Notification
from api.utilis.logging import logger


class NotificationService:

    @staticmethod
    def create_notification(
        db: Session,
        user_id: UUID,
        notification_type: str,
        title: str,
        message: str,
        reference_id: UUID | None = None,
        reference_type: str | None = None,
        commit: bool = True,
    ) -> Notification:

        notification = Notification(
            user_id=user_id,
            type=notification_type,
            title=title,
            message=message,
            reference_id=reference_id,
            reference_type=reference_type,
            is_read=False,
        )

        db.add(notification)

        if commit:
            db.commit()
            db.refresh(notification)
        else:
            db.flush()

        logger.info(
            "Notification created for user %s: %s",
            user_id,
            notification_type,
        )

        return notification

    @staticmethod
    def get_notifications(
        db: Session,
        user_id: UUID,
        limit: int = 30,
        offset: int = 0,
        unread_only: bool = False,
    ):

        query = db.query(Notification).filter(
            Notification.user_id == user_id
        )

        if unread_only:
            query = query.filter(Notification.is_read.is_(False))

        total = query.count()

        notifications = (
            query.order_by(Notification.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

        unread_count = (
            db.query(func.count(Notification.id))
            .filter(
                Notification.user_id == user_id,
                Notification.is_read.is_(False),
            )
            .scalar()
            or 0
        )

        return {
            "notifications": notifications,
            "unread_count": unread_count,
            "total": total,
        }

    @staticmethod
    def get_unread_count(
        db: Session,
        user_id: UUID,
    ) -> int:

        return (
            db.query(func.count(Notification.id))
            .filter(
                Notification.user_id == user_id,
                Notification.is_read.is_(False),
            )
            .scalar()
            or 0
        )

    @staticmethod
    def mark_as_read(
        db: Session,
        user_id: UUID,
        notification_id: UUID,
    ) -> Notification | None:

        notification = (
            db.query(Notification)
            .filter(
                Notification.id == notification_id,
                Notification.user_id == user_id,
            )
            .first()
        )

        if not notification:
            return None

        if not notification.is_read:
            notification.is_read = True
            notification.read_at = datetime.now(timezone.utc)

            db.commit()
            db.refresh(notification)

        return notification

    @staticmethod
    def mark_all_as_read(
        db: Session,
        user_id: UUID,
    ) -> int:

        now = datetime.now(timezone.utc)

        updated = (
            db.query(Notification)
            .filter(
                Notification.user_id == user_id,
                Notification.is_read.is_(False),
            )
            .update(
                {
                    Notification.is_read: True,
                    Notification.read_at: now,
                },
                synchronize_session=False,
            )
        )

        db.commit()

        return updated

    @staticmethod
    def delete_notification(
        db: Session,
        user_id: UUID,
        notification_id: UUID,
    ) -> bool:

        notification = (
            db.query(Notification)
            .filter(
                Notification.id == notification_id,
                Notification.user_id == user_id,
            )
            .first()
        )

        if not notification:
            return False

        db.delete(notification)
        db.commit()

        return True
