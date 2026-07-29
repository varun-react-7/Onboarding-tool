"""
signature_generator.py
======================
Auto-generates a handwriting-style CEO signature image using Pillow
and the GreatVibes-Regular.ttf font (bundled under assets/contracts/fonts/).

If the font is unavailable, falls back to the default Pillow bitmap font.
"""

from pathlib import Path
import os
from PIL import Image, ImageDraw, ImageFont

# Font lives in the source tree (shipped with the image, read-only)
_SRC_ASSETS = Path(__file__).parent.parent / "assets" / "contracts"
FONT_PATH = _SRC_ASSETS / "fonts" / "GreatVibes-Regular.ttf"

# Generated signature is stored in the persistent uploads volume
_STORAGE_ROOT = Path(os.environ.get("STORAGE_PATH", "/app/uploads"))
ASSETS_PATH = _STORAGE_ROOT / "contracts"
SIGNATURE_PATH = ASSETS_PATH / "ceo_signature.png"


def generate_signature_from_name(ceo_name: str) -> Path:
    """
    Render *ceo_name* in a handwriting font onto a transparent PNG,
    save it at SIGNATURE_PATH, and return the path.
    """
    img = Image.new("RGBA", (400, 120), (255, 255, 255, 0))
    draw = ImageDraw.Draw(img)

    try:
        font = ImageFont.truetype(str(FONT_PATH), size=60)
    except Exception:
        # Graceful fallback — no font file present yet
        font = ImageFont.load_default()

    # Centre the name in the image
    bbox = draw.textbbox((0, 0), ceo_name, font=font)
    x = max(0, (400 - (bbox[2] - bbox[0])) // 2)
    y = max(0, (120 - (bbox[3] - bbox[1])) // 2)

    draw.text((x, y), ceo_name, fill=(10, 10, 80, 220), font=font)

    ASSETS_PATH.mkdir(parents=True, exist_ok=True)
    img.save(str(SIGNATURE_PATH), "PNG")
    return SIGNATURE_PATH


def get_or_generate_signature(ceo_name: str) -> Path:
    """
    Return the existing signature path if one has already been saved
    (either uploaded or auto-generated); otherwise generate a new one.
    """
    if SIGNATURE_PATH.exists():
        return SIGNATURE_PATH
    return generate_signature_from_name(ceo_name)
