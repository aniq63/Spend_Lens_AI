
import io
import os
from typing import Any

import requests
from dotenv import load_dotenv
from PIL import Image, ImageOps, UnidentifiedImageError

from api.utilis.exception import MyException
from api.utilis.logging import logger

load_dotenv()


class OCRSpaceService:
    """OCR.space Engine 3 integration."""

    API_URL = "https://api.ocr.space/parse/image"
    ENGINE = 3
    TIMEOUT = 180
    MAX_UPLOAD_BYTES = 950 * 1024
    MAX_IMAGE_DIMENSION = 2400
    JPEG_QUALITIES = (85, 75, 65, 55)

    def __init__(self):
        self.api_key = os.getenv("OCR_API_KEY")

        if not self.api_key:
            raise ValueError("OCR_API_KEY is missing from .env")

    @classmethod
    def _prepare_image(
        cls,
        image_bytes: bytes,
        filename: str,
        content_type: str,
    ) -> tuple[bytes, str, str]:
        """Downscale and recompress images above OCR.space's upload limit."""

        if len(image_bytes) <= cls.MAX_UPLOAD_BYTES:
            return image_bytes, filename, content_type

        try:
            with Image.open(io.BytesIO(image_bytes)) as source:
                image = ImageOps.exif_transpose(source)
                image = cls._to_rgb(image)
                image.thumbnail(
                    (cls.MAX_IMAGE_DIMENSION, cls.MAX_IMAGE_DIMENSION),
                    Image.Resampling.LANCZOS,
                )

                compressed = cls._compress_jpeg(image)

                while len(compressed) > cls.MAX_UPLOAD_BYTES:
                    width, height = image.size

                    if max(width, height) <= 600:
                        break

                    image = image.resize(
                        (
                            max(1, int(width * 0.75)),
                            max(1, int(height * 0.75)),
                        ),
                        Image.Resampling.LANCZOS,
                    )
                    compressed = cls._compress_jpeg(image)

            if len(compressed) > cls.MAX_UPLOAD_BYTES:
                logger.warning(
                    "Could not compress %s below %s bytes (still %s bytes)",
                    filename,
                    cls.MAX_UPLOAD_BYTES,
                    len(compressed),
                )
            else:
                logger.info(
                    "Compressed %s from %s to %s bytes for OCR.space",
                    filename,
                    len(image_bytes),
                    len(compressed),
                )

            return compressed, cls._jpeg_filename(filename), "image/jpeg"

        except (UnidentifiedImageError, OSError):
            logger.warning(
                "Could not decode %s for OCR.space compression",
                filename,
                exc_info=True,
            )
            return image_bytes, filename, content_type

    @staticmethod
    def _to_rgb(image: Image.Image) -> Image.Image:
        if image.mode == "RGB":
            return image

        if image.mode in ("RGBA", "LA", "P"):
            rgba = image.convert("RGBA")
            background = Image.new("RGB", rgba.size, (255, 255, 255))
            background.paste(rgba, mask=rgba.getchannel("A"))
            return background

        return image.convert("RGB")

    @classmethod
    def _compress_jpeg(cls, image: Image.Image) -> bytes:
        compressed = b""

        for quality in cls.JPEG_QUALITIES:
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=quality, optimize=True)
            compressed = buffer.getvalue()

            if len(compressed) <= cls.MAX_UPLOAD_BYTES:
                return compressed

        return compressed

    @staticmethod
    def _jpeg_filename(filename: str) -> str:
        stem, _ = os.path.splitext(filename or "receipt")
        return f"{stem or 'receipt'}.jpg"

    def extract_text(
        self,
        image_bytes: bytes,
        filename: str,
        content_type: str | None = None,
    ) -> dict[str, Any]:

        if not image_bytes:
            raise ValueError("Uploaded image is empty")

        upload_bytes, upload_filename, upload_content_type = (
            self._prepare_image(
                image_bytes,
                filename,
                content_type or "application/octet-stream",
            )
        )

        try:
            response = requests.post(
                self.API_URL,
                headers={"apikey": self.api_key},
                files={
                    "file": (
                        upload_filename,
                        upload_bytes,
                        upload_content_type,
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

        except requests.HTTPError as exc:
            logger.exception("OCR.space request failed")

            if exc.response is not None and exc.response.status_code == 413:
                raise RuntimeError(
                    "Receipt image is too large for OCR.space"
                ) from exc

            raise RuntimeError("Unable to communicate with OCR.space") from exc

        except requests.RequestException as exc:
            logger.exception("OCR.space request failed")
            raise RuntimeError("Unable to communicate with OCR.space") from exc

        except Exception as exc:
            logger.exception("Receipt OCR extraction failed")
            raise
