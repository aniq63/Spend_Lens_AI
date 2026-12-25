import hashlib
import hmac
import os
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from api.database.connection import get_db
from api.database.models import Profile
from api.schemas.auth_schema import (
    LoginRequest,
    RefreshTokenRequest,
    SignupRequest,
)
from api.utilis.logging import logger


load_dotenv()

JWT_SECRET = os.getenv("JWT_SECRET")

if not JWT_SECRET:
    raise ValueError("JWT_SECRET is missing from .env")

ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.getenv("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "60")
)
REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("JWT_REFRESH_TOKEN_EXPIRE_DAYS", "30"))
PBKDF2_ITERATIONS = 310_000
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)

security = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
    )
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not stored_hash:
        return False

    try:
        algorithm, iterations, salt_hex, hash_hex = stored_hash.split("$")

        if algorithm != "pbkdf2_sha256":
            return False

        derived = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            bytes.fromhex(salt_hex),
            int(iterations),
        )

        return hmac.compare_digest(derived.hex(), hash_hex)
    except (ValueError, TypeError):
        return False


def create_token(profile: Profile, token_type: str, expires_delta: timedelta) -> str:
    now = datetime.now(timezone.utc)

    payload = {
        "sub": str(profile.id),
        "type": token_type,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
        "jti": secrets.token_hex(16),
    }

    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def issue_tokens(profile: Profile) -> dict[str, Any]:
    access_delta = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    refresh_delta = timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)

    return {
        "access_token": create_token(profile, "access", access_delta),
        "refresh_token": create_token(profile, "refresh", refresh_delta),
        "token_type": "bearer",
        "expires_in": int(access_delta.total_seconds()),
    }


def decode_token(token: str, expected_type: str) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    if payload.get("type") != expected_type or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    return payload


def serialize_user(profile: Profile) -> dict[str, Any]:
    created_at = profile.created_at or datetime.now(timezone.utc)

    return {
        "id": str(profile.id),
        "email": profile.email,
        "full_name": profile.full_name,
        "email_confirmed_at": created_at.isoformat(),
        "created_at": created_at.isoformat(),
    }


def get_profile_from_token(
    token: str,
    expected_type: str,
    db: Session,
) -> Profile:
    payload = decode_token(token, expected_type)

    try:
        profile_id = uuid.UUID(payload["sub"])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    profile = db.get(Profile, profile_id)

    if not profile:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    return profile


# -----------------------------
# Signup
# -----------------------------

@router.post("/signup", status_code=status.HTTP_201_CREATED)
def signup(request: SignupRequest, db: Session = Depends(get_db)):
    email = request.email.strip().lower()
    full_name = request.full_name.strip()

    if not EMAIL_PATTERN.match(email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid email address.",
        )

    existing = (
        db.query(Profile)
        .filter(func.lower(Profile.email) == email)
        .first()
    )

    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please sign in.",
        )

    profile = Profile(
        id=uuid.uuid4(),
        email=email,
        full_name=full_name,
        password_hash=hash_password(request.password),
    )

    try:
        db.add(profile)
        db.commit()
        db.refresh(profile)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please sign in.",
        )

    logger.info("New user registered: user_id=%s", profile.id)

    return {
        "message": "Registration successful.",
        "user": serialize_user(profile),
        "session": issue_tokens(profile),
    }


# -----------------------------
# Login
# -----------------------------

@router.post("/login")
def login(request: LoginRequest, db: Session = Depends(get_db)):
    email = request.email.strip().lower()

    profile = (
        db.query(Profile)
        .filter(func.lower(Profile.email) == email)
        .first()
    )

    if not profile or not verify_password(request.password, profile.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid login credentials.",
        )

    logger.info("User logged in: user_id=%s", profile.id)

    return {
        "message": "Login successful.",
        **issue_tokens(profile),
        "user": serialize_user(profile),
    }


# -----------------------------
# Refresh Access Token
# -----------------------------

@router.post("/refresh")
def refresh_token(request: RefreshTokenRequest, db: Session = Depends(get_db)):
    profile = get_profile_from_token(request.refresh_token, "refresh", db)

    return {
        "message": "Token refreshed successfully.",
        **issue_tokens(profile),
    }


# -----------------------------
# Current Authenticated User
# -----------------------------

def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    profile = get_profile_from_token(credentials.credentials, "access", db)

    return serialize_user(profile)


@router.get("/me")
def get_me(current_user: dict[str, Any] = Depends(get_current_user)):
    return current_user


# -----------------------------
# Logout
# -----------------------------

@router.post("/logout")
def logout(current_user: dict[str, Any] = Depends(get_current_user)):
    logger.info("User logged out: user_id=%s", current_user["id"])

    return {
        "message": "Logout successful."
    }
