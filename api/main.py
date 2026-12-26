
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from api.utilis.exception import MyException
from api.utilis.logging import logger

from api.routes import (
    assistant,
    auth,
    categories,
    currency_code,
    notifications,
    receipts,
    reports,
    analytics,
    dashboard,
    transactions
)


# ---------------------------------------
# Application Lifespan
# ---------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("SpendLens AI API starting...")

    yield

    logger.info("SpendLens AI API shutting down...")


# ---------------------------------------
# FastAPI Application
# ---------------------------------------

app = FastAPI(
    title="SpendLens AI API",
    description=(
        "An AI-powered personal expense intelligence system "
        "for receipt processing, expense tracking, analytics, "
        "and intelligent financial insights."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)


# ---------------------------------------
# CORS Configuration
# ---------------------------------------

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restrict to known origins when needed.
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------
# Global Exception Handlers
# ---------------------------------------

@app.exception_handler(MyException)
async def handle_custom_exception(
    request: Request,
    exc: MyException,
):
    logger.error(
        "Application error: %s | Path: %s",
        exc.error_message,
        request.url.path,
    )

    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "message": "An internal application error occurred.",
            "path": request.url.path,
        },
    )


@app.exception_handler(Exception)
async def handle_unexpected_exception(
    request: Request,
    exc: Exception,
):
    logger.exception(
        "Unhandled exception | Path: %s",
        request.url.path,
    )

    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "message": "Internal server error.",
            "path": request.url.path,
        },
    )


# ---------------------------------------
# API Router Registration
# ---------------------------------------

API_PREFIX = "/api/v1"

routers = [
    auth.router,
    categories.router,
    currency_code.router,
    receipts.router,
    dashboard.router,
    transactions.router,
    analytics.router,
    assistant.router,
    notifications.router,
    reports.router,
]

for router in routers:
    app.include_router(router, prefix=API_PREFIX)


# ---------------------------------------
# Root Endpoint
# ---------------------------------------

@app.get("/", tags=["General"])
async def root():
    return {
        "success": True,
        "message": "Welcome to SpendLens AI API.",
        "version": app.version,
        "documentation": "/docs",
    }


# ---------------------------------------
# Health Check
# ---------------------------------------

@app.get("/health", tags=["General"])
async def health_check():
    return {
        "success": True,
        "status": "healthy",
        "service": "SpendLens AI API",
    }
