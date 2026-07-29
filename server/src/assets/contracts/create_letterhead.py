"""
create_letterhead.py  ─  Run once to bootstrap the letterhead template.

Usage (from the server/ directory):
    python src/assets/contracts/create_letterhead.py

Creates:  server/src/assets/contracts/letterhead_template.docx
"""

from pathlib import Path
from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH


def create_letterhead():
    doc = Document()

    # Wide margins for a letterhead feel
    for section in doc.sections:
        section.top_margin = Inches(1.0)
        section.bottom_margin = Inches(1.0)
        section.left_margin = Inches(1.2)
        section.right_margin = Inches(1.2)

    # Placeholder paragraph — contract_builder.py will replace/remove this
    p = doc.add_paragraph("{{CONTRACT_CONTENT}}")
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    for run in p.runs:
        run.font.size = Pt(1)   # Nearly invisible placeholder

    out_path = Path(__file__).parent / "letterhead_template.docx"
    doc.save(str(out_path))
    print(f"Created: {out_path}")


if __name__ == "__main__":
    create_letterhead()
