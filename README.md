<h1 align="center">
  <img src="docs/assets/logos/SpendLens%20AI%20logo.jpeg" alt="SpendLens AI" width="520">
</h1>

<p align="center">
  <strong>Make every receipt a clearer picture of your finances.</strong>
</p>

<p align="center">
  Capture, categorize, and understand personal expenses through a mobile-first receipt intelligence experience.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-in%20development-F2B84B?style=for-the-badge" alt="Project status: in development">
</p>

---

## Overview

SpendLens AI is a mobile personal-finance application that converts receipts into structured financial records. The platform combines optical character recognition, language-model parsing, transaction analytics, and restock prediction to help users understand their spending and plan recurring purchases.

The repository contains:

- An Expo and React Native mobile application
- A FastAPI backend API
- PostgreSQL and Supabase-compatible database models and schema
- OCR, receipt parsing, analytics, reporting, notification, and assistant services
- Automated receipt and expense workflows

## Core Features

- Receipt capture from the camera or image library
- Manual expense entry and receipt review
- OCR text extraction and AI-assisted receipt parsing
- Automatic merchant, category, product, and item organization
- Expense dashboards and spending analytics
- Monthly financial reports with AI-generated summaries
- Repeat-purchase and restock predictions
- Conversational financial assistant
- Budget, bill, and restock notifications
- JWT-based authentication and refresh-token support
- Multi-currency values and category preferences

## Technology Stack

### Mobile

- React Native
- Expo SDK
- Expo Router
- TypeScript
- Expo Camera and Image Picker
- Secure storage and protected API requests

### Backend

- Python
- FastAPI
- SQLAlchemy and Psycopg
- PostgreSQL or Supabase
- PyJWT
- Groq language models
- OCR.space
- python-dotenv
- Pytest

## System Architecture

```text
Expo Mobile Application
        |
        | REST API
        v
FastAPI API (/api/v1)
        |
        +--> Authentication and authorization
        +--> Receipt and OCR processing
        +--> Transaction and category management
        +--> Analytics and dashboard services
        +--> Financial assistant and report generation
        +--> Restock prediction services
        |
        v
PostgreSQL / Supabase
```

The backend exposes versioned endpoints for authentication, categories, currencies, receipts, dashboard data, transactions, analytics, the assistant, notifications, and reports.

## Project Structure

```text
Spend_Lens_AI/
├── api/
│   ├── database/       PostgreSQL models, connection, and schema
│   ├── routes/         FastAPI endpoint modules
│   ├── schemas/        Request and response models
│   ├── services/       OCR, parsing, analytics, reports, and assistant logic
│   ├── tests/          Backend tests
│   └── main.py         FastAPI application entry point
├── docs/
│   └── assets/logos/   Project branding assets
├── mobile/
│   ├── src/app/        Expo Router screens
│   ├── src/components/ Reusable mobile components
│   ├── src/context/    Application state providers
│   ├── src/hooks/      Shared React hooks
│   ├── src/services/   API, storage, cache, and domain services
│   └── src/utils/      Shared mobile utilities
└── ml/
    └── notebooks/      Model and OCR experimentation
```

## Getting Started

### Prerequisites

- Python 3.10 or newer
- Node.js and npm
- A PostgreSQL database or Supabase project
- An OCR.space API key
- A Groq API key
- Expo Go, an Android emulator, an iOS simulator, or a supported web browser

### 1. Configure the Database

Create a PostgreSQL database and run:

```sql
api/database/spendlens_schema.sql
```

This schema creates the application tables and relationships for profiles, categories, merchants, receipts, receipt items, products, conversations, notifications, reports, restock predictions, and feedback.

Use a PostgreSQL connection string such as:

```text
postgresql://username:password@host:5432/database
```

### 2. Configure the Backend

From the repository root, create a virtual environment and install dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r api/requirements.txt
```

Create an environment file at the repository root named `.env`:

```dotenv
DATABASE_URL=postgresql://username:password@host:5432/database
JWT_SECRET=replace_with_a_long_random_secret
JWT_ACCESS_TOKEN_EXPIRE_MINUTES=60
JWT_REFRESH_TOKEN_EXPIRE_DAYS=30
OCR_API_KEY=your_ocr_space_api_key
GROQ_API_KEY=your_groq_api_key
```

Never commit real API keys or database credentials to source control.

Start the API from the repository root:

```powershell
uvicorn api.main:app --reload
```

The API is then available at:

- Health check: `http://127.0.0.1:8000/health`
- Swagger documentation: `http://127.0.0.1:8000/docs`
- ReDoc documentation: `http://127.0.0.1:8000/redoc`

All application routes use the `/api/v1` prefix.

### 3. Configure the Mobile Application

Install the mobile dependencies:

```powershell
cd mobile
npm install
```

Create `mobile/.env` and configure the local or deployed backend URL:

```dotenv
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

When testing on a physical device, replace `127.0.0.1` with the development computer's LAN IP address and ensure that the API and mobile device can reach each other.

Restart Expo after changing environment values.

Start the application:

```powershell
npm start
```

Expo provides options for Android, iOS, web, and Expo Go.

Additional scripts:

```powershell
npm run android
npm run ios
npm run web
npm run lint
```

## Backend Tests

Run the backend test suite from the repository root:

```powershell
pytest
```

Test configuration is located in `api/pytest.ini`.

## API Summary

The backend provides route groups for:

- Authentication and JWT token management
- User profiles and categories
- Currency data
- Receipt upload, OCR, review, and extraction
- Transactions and expense records
- Dashboard and analytics
- AI-assisted financial conversations
- Reports and report summaries
- Notifications

## Development Status

**In development (proposal stage)**

SpendLens AI is currently in active development. Features and integrations may change as the application progresses from proposal through implementation and validation.

## Security Notes

- Keep `JWT_SECRET`, `DATABASE_URL`, `OCR_API_KEY`, and `GROQ_API_KEY` private.
- The default CORS configuration permits all origins and should be restricted before production deployment.
- Obtain database credentials and third-party API keys through environment variables rather than source files.
- Review authentication, refresh-token handling, and API authorization before public release.

## License

This project is licensed under the MIT License. See the `LICENSE` file for details.