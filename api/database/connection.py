
import os
from urllib.parse import quote, unquote

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise ValueError("DATABASE_URL is missing from .env")


def normalize_database_url(url: str) -> str:
    """Normalize PostgreSQL URL for SQLAlchemy + Psycopg 3."""

    url = url.strip()

    if url.startswith("postgres://"):
        scheme, rest = url.split("://", 1)
        scheme = "postgresql+psycopg"

    elif url.startswith("postgresql://"):
        scheme, rest = url.split("://", 1)
        scheme = "postgresql+psycopg"

    elif url.startswith("postgresql+psycopg://"):
        scheme, rest = url.split("://", 1)

    else:
        return url

    userinfo, separator, host_and_database = rest.rpartition("@")

    if not separator:
        return url

    username, colon, password = userinfo.partition(":")

    if not colon:
        return url

    return (
        f"{scheme}://{quote(unquote(username), safe='')}:"
        f"{quote(unquote(password), safe='')}"
        f"@{host_and_database}"
    )


# Database URL
DATABASE_URL = normalize_database_url(DATABASE_URL)


# SQLAlchemy engine
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=5,
    echo=False,
)


# Session factory
SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


# FastAPI database dependency
def get_db():
    db = SessionLocal()

    try:
        yield db
    finally:
        db.close()
