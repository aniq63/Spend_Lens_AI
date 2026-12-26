
import os
from typing import Any

import requests
from dotenv import load_dotenv

from api.utilis.exception import MyException
from api.utilis.logging import logger

load_dotenv()


class OCRSpaceService:
    """OCR.space Engine 3 integration."""

    API_URL = "https://api.ocr.space/parse/image"
    ENGINE = 3
    TIMEOUT = 180

    def __init__(self):
        self.api_key = os.getenv("OCR_API_KEY")

        if not self.api_key:
            raise ValueError("OCR_API_KEY is missing from .env")

    def extract_text(
        self,
        image_bytes: bytes,
        filename: str,
        content_type: str | None = None,
    ) -> dict[str, Any]:

        if not image_bytes:
            raise ValueError("Uploaded image is empty")

        try:
            response = requests.post(
                self.API_URL,
                headers={"apikey": self.api_key},
                files={
                    "file": (
                        filename,
                        image_bytes,
                        content_type or "application/octet-stream",
                    )
                },
                data={
                    "OCREngine": self.ENGINE,
                    "isTable": "true",
                    "scale": "true",
                    "detectOrientation": "true",
                },
                timeout=self.TIMEOUT,
            )

            response.raise_for_status()
            result = response.json()

            if result.get("IsErroredOnProcessing"):
                error = result.get("ErrorMessage", "Unknown OCR error")
                raise RuntimeError(str(error))

            parsed_results = result.get("ParsedResults") or []

            if not parsed_results:
                raise ValueError("OCR returned no parsed results")

            extracted_text = "\n".join(
                item.get("ParsedText", "")
                for item in parsed_results
            ).strip()

            if not extracted_text:
                raise ValueError("No readable text found in receipt")

            # OCR.space may include word-level confidence.
            confidences = []

            for parsed in parsed_results:
                overlay = parsed.get("TextOverlay") or {}

                for line in overlay.get("Lines", []):
                    for word in line.get("Words", []):
                        confidence = word.get("WordConf")

                        if confidence is not None:
                            try:
                                confidences.append(float(confidence))
                            except (TypeError, ValueError):
                                pass

            average_confidence = (
                round(sum(confidences) / len(confidences), 2)
                if confidences
                else None
            )

            logger.info(
                "OCR completed successfully for file: %s",
                filename,
            )

            return {
                "extracted_text": extracted_text,
                "ocr_confidence": average_confidence,
                "processing_time_ms": result.get(
                    "ProcessingTimeInMilliseconds"
                ),
                "ocr_engine": self.ENGINE,
            }

        except requests.RequestException as exc:
            logger.exception("OCR.space request failed")
            raise RuntimeError("Unable to communicate with OCR.space") from exc

        except Exception as exc:
            logger.exception("Receipt OCR extraction failed")
            raise
