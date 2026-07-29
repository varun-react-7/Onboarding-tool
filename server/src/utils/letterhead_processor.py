"""
letterhead_processor.py
=======================
Converts an uploaded letterhead file (PDF or DOCX) into a PNG image
that can be used as a full-page background in the generated contract DOCX.

Strategy:
  • PDF  → LibreOffice headless converts to PNG (page 1 only)
  • DOCX → LibreOffice headless converts to PDF first, then to PNG
  • Falls back gracefully — if conversion fails, returns None and
    contract generation continues without a letterhead background.
"""

import logging
import os
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Optional

logger = logging.getLogger("letterhead_processor")

_STORAGE_ROOT = Path(os.environ.get("STORAGE_PATH", "/app/uploads"))
LETTERHEAD_DIR = _STORAGE_ROOT / "letterheads"


def _ensure_dir() -> None:
    LETTERHEAD_DIR.mkdir(parents=True, exist_ok=True)


def save_letterhead(file_bytes: bytes, original_filename: str) -> Path:
    """Persist uploaded letterhead to disk and return its path."""
    _ensure_dir()
    ext = Path(original_filename).suffix.lower()  # .pdf or .docx
    dest = LETTERHEAD_DIR / f"{uuid.uuid4().hex}{ext}"
    dest.write_bytes(file_bytes)
    logger.info(f"Letterhead saved: {dest}")
    return dest


def convert_letterhead_to_png(letterhead_path: Path) -> Optional[Path]:
    """
    Convert the first page of the letterhead (PDF or DOCX) to a PNG image.
    Returns the PNG path, or None on failure.
    """
    ext = letterhead_path.suffix.lower()
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)

        # ── Step 1: ensure we have a PDF ────────────────────────────────────
        if ext == ".docx":
            pdf_path = _docx_to_pdf(letterhead_path, tmp_path)
            if pdf_path is None:
                return None
        elif ext == ".pdf":
            pdf_path = letterhead_path
        else:
            logger.warning(f"Unsupported letterhead format: {ext}")
            return None

        # ── Step 2: PDF page 1 → PNG ─────────────────────────────────────
        png_path = _pdf_page1_to_png(pdf_path, tmp_path)
        if png_path is None:
            return None

        # ── Step 3: copy PNG to persistent letterhead dir ────────────────
        _ensure_dir()
        dest_png = LETTERHEAD_DIR / f"{letterhead_path.stem}_bg.png"
        shutil.copy2(str(png_path), str(dest_png))
        logger.info(f"Letterhead background PNG: {dest_png}")
        return dest_png


def _docx_to_pdf(docx_path: Path, out_dir: Path) -> Optional[Path]:
    """Use LibreOffice to convert DOCX → PDF."""
    try:
        result = subprocess.run(
            [
                "libreoffice", "--headless", "--convert-to", "pdf",
                "--outdir", str(out_dir), str(docx_path),
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
        if result.returncode != 0:
            logger.error(f"LibreOffice DOCX→PDF failed: {result.stderr}")
            return None
        pdf_candidate = out_dir / (docx_path.stem + ".pdf")
        return pdf_candidate if pdf_candidate.exists() else None
    except (FileNotFoundError, subprocess.TimeoutExpired) as exc:
        logger.error(f"LibreOffice not available or timed out: {exc}")
        return None


def _pdf_page1_to_png(pdf_path: Path, out_dir: Path) -> Optional[Path]:
    """
    Convert first page of PDF to PNG.
    Tries pdf2image (poppler) first, falls back to LibreOffice Draw export.
    """
    # Attempt 1: pdf2image / pdftoppm
    try:
        from pdf2image import convert_from_path  # type: ignore
        images = convert_from_path(
            str(pdf_path),
            first_page=1,
            last_page=1,
            dpi=150,
            output_folder=str(out_dir),
            fmt="png",
            output_file="lh_page",
        )
        if images:
            # pdf2image writes files like lh_page0001-1.ppm or lh_page-1.png
            for candidate in sorted(out_dir.glob("lh_page*")):
                if candidate.suffix.lower() in (".png", ".ppm", ".jpg"):
                    return candidate
    except Exception as exc:
        logger.debug(f"pdf2image unavailable or failed ({exc}), trying LibreOffice Draw export")

    # Attempt 2: LibreOffice Draw → PNG (correct filter for PDF files)
    try:
        result = subprocess.run(
            [
                "libreoffice", "--headless", "--convert-to", "png",
                "--outdir", str(out_dir), str(pdf_path),
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
        png_candidate = out_dir / (pdf_path.stem + ".png")
        if result.returncode == 0 and png_candidate.exists():
            return png_candidate
        logger.error(f"LibreOffice PDF→PNG failed: {result.stderr}")
    except (FileNotFoundError, subprocess.TimeoutExpired) as exc:
        logger.error(f"LibreOffice PDF→PNG not available: {exc}")

    # Attempt 3: pdftoppm (poppler CLI, no python binding needed)
    try:
        out_prefix = str(out_dir / "lh_pdftoppm")
        result = subprocess.run(
            ["pdftoppm", "-png", "-r", "150", "-l", "1", str(pdf_path), out_prefix],
            capture_output=True,
            text=True,
            timeout=60,
        )
        if result.returncode == 0:
            candidates = sorted(out_dir.glob("lh_pdftoppm*.png"))
            if candidates:
                return candidates[0]
    except (FileNotFoundError, subprocess.TimeoutExpired) as exc:
        logger.error(f"pdftoppm not available: {exc}")

    logger.error("All PDF→PNG conversion methods failed for letterhead.")
    return None


def get_letterhead_png(letterhead_path: Path) -> Optional[Path]:
    """
    High-level helper: convert & cache letterhead PNG.
    Returns the PNG path or None.

    Caching: if a PNG for this exact source file already exists and is newer
    than the source, return it directly without re-converting.
    """
    _ensure_dir()
    cached_png = LETTERHEAD_DIR / f"{letterhead_path.stem}_bg.png"

    # Return cached PNG if it exists and is up-to-date
    if cached_png.exists():
        src_mtime  = letterhead_path.stat().st_mtime if letterhead_path.exists() else 0
        png_mtime  = cached_png.stat().st_mtime
        if png_mtime >= src_mtime:
            logger.info(f"Using cached letterhead PNG: {cached_png}")
            return cached_png

    return convert_letterhead_to_png(letterhead_path)
