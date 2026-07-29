"""
artifact_exporter.py
====================
Converts a generated artifact (Markdown text) into a professionally formatted PDF.

Pipeline:  Markdown  →  .docx  (python-docx, fully styled)  →  .pdf  (LibreOffice headless)

Design goals
────────────
• Branded cover page  : logo, document title, client · project meta, generation date
• Per-page header     : logo left, document title right (via python-docx header XML)
• Per-page footer     : confidentiality notice left, page number right
• Typography          : Inter/Calibri body, clear heading hierarchy (H1→H4)
• Tables              : navy header row, alternating light rows, auto column widths
• Inline markdown     : **bold**, *italic*, `code` properly parsed in every paragraph
• Keep-with-next      : headings never orphaned at page bottoms
• Code blocks         : shaded box, monospace font
• Nested lists        : 2-level bullet/ordered with proper indentation
• Horizontal rules    : thin grey border paragraph
"""

from __future__ import annotations

import os
import re
import subprocess
import tempfile
import logging
from datetime import datetime
from pathlib import Path
from typing import Optional

from docx import Document
from docx.shared import Inches, Pt, RGBColor, Emu
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.opc.constants import RELATIONSHIP_TYPE as RT

logger = logging.getLogger("artifact_exporter")

# ── Asset paths ───────────────────────────────────────────────────────────────
_STORAGE_ROOT = Path(os.environ.get("STORAGE_PATH", "/app/uploads"))
_LOGO_PATH    = _STORAGE_ROOT / "contracts" / "company_logo.png"

if not _LOGO_PATH.exists():
    _ASSETS_DIR  = Path(__file__).parent.parent / "assets" / "contracts"
    _LOGO_PATH   = _ASSETS_DIR / "company_logo.png"

# ── Brand palette ─────────────────────────────────────────────────────────────
NAVY         = RGBColor(0x1A, 0x1A, 0x4E)   # primary dark
TEAL         = RGBColor(0x00, 0x87, 0x8A)   # accent
SKY          = RGBColor(0x0E, 0xA5, 0xE9)   # H2 accent
SLATE        = RGBColor(0x33, 0x41, 0x55)   # H3 / muted
DARK_TEXT    = RGBColor(0x1C, 0x1C, 0x1C)   # body
MID_GREY     = RGBColor(0x55, 0x55, 0x77)   # meta / captions
LIGHT_GREY   = RGBColor(0xF5, 0xF5, 0xF7)   # code block background
WHITE        = RGBColor(0xFF, 0xFF, 0xFF)
CODE_RED     = RGBColor(0xC7, 0x25, 0x4F)   # inline code text
TABLE_ALT    = "EFF6FF"                      # even data-row fill (hex str)
TABLE_HEADER = "1A1A4E"                      # header row fill
TABLE_WHITE  = "FFFFFF"                      # odd data-row fill

# ── Font stack ────────────────────────────────────────────────────────────────
BODY_FONT  = "Calibri"
MONO_FONT  = "Courier New"


# ═══════════════════════════════════════════════════════════════════════════════
# Low-level XML helpers
# ═══════════════════════════════════════════════════════════════════════════════

def _set_run_font(run, name: str = BODY_FONT) -> None:
    run.font.name = name
    r = run._r
    rPr = r.get_or_add_rPr()
    rFonts = OxmlElement("w:rFonts")
    rFonts.set(qn("w:ascii"), name)
    rFonts.set(qn("w:hAnsi"), name)
    rFonts.set(qn("w:cs"),    name)
    rPr.insert(0, rFonts)


def _keep_with_next(para) -> None:
    """Prevent a page break between this paragraph and the next."""
    pPr = para._p.get_or_add_pPr()
    kwn = OxmlElement("w:keepWithNext")
    pPr.append(kwn)
    kl = OxmlElement("w:keepLines")
    pPr.append(kl)


def _para_shade(para, fill_hex: str) -> None:
    """Apply a solid background shading to the whole paragraph."""
    pPr = para._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"),   "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"),  fill_hex)
    pPr.append(shd)


def _set_para_border_left(para, color_hex: str = "00878A", sz: str = "24") -> None:
    pPr  = para._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    left = OxmlElement("w:left")
    left.set(qn("w:val"),   "single")
    left.set(qn("w:sz"),    sz)
    left.set(qn("w:space"), "8")
    left.set(qn("w:color"), color_hex)
    pBdr.append(left)
    pPr.append(pBdr)


def _set_para_border_bottom(para, color_hex: str = "CCCCCC", sz: str = "4") -> None:
    pPr    = para._p.get_or_add_pPr()
    pBdr   = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"),   "single")
    bottom.set(qn("w:sz"),    sz)
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), color_hex)
    pBdr.append(bottom)
    pPr.append(pBdr)


def _set_cell_bg(cell, hex_color: str) -> None:
    tc   = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd  = OxmlElement("w:shd")
    shd.set(qn("w:val"),   "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"),  hex_color)
    tcPr.append(shd)


def _set_cell_borders(cell, color: str = "D0E4F7") -> None:
    tc       = cell._tc
    tcPr     = tc.get_or_add_tcPr()
    tcBorders = OxmlElement("w:tcBorders")
    for side in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"),   "single")
        el.set(qn("w:sz"),    "4")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), color)
        tcBorders.append(el)
    tcPr.append(tcBorders)


def _set_cell_valign(cell, align: str = "center") -> None:
    tc   = cell._tc
    tcPr = tc.get_or_add_tcPr()
    vAlign = OxmlElement("w:vAlign")
    vAlign.set(qn("w:val"), align)
    tcPr.append(vAlign)


def _add_page_break(doc: Document) -> None:
    para = doc.add_paragraph()
    run  = para.add_run()
    run.add_break(__import__("docx.enum.text", fromlist=["WD_BREAK"]).WD_BREAK.PAGE)


def _set_table_autofit(table) -> None:
    """Make all table columns share width evenly (auto-fit)."""
    tbl   = table._tbl
    tblPr = tbl.find(qn("w:tblPr"))
    if tblPr is None:
        tblPr = OxmlElement("w:tblPr")
        tbl.insert(0, tblPr)
    tblW = OxmlElement("w:tblW")
    tblW.set(qn("w:w"),    "5000")
    tblW.set(qn("w:type"), "pct")
    tblPr.append(tblW)


# ═══════════════════════════════════════════════════════════════════════════════
# Header / Footer
# ═══════════════════════════════════════════════════════════════════════════════

def _add_header(section, doc_title: str) -> None:
    """
    Running header: logo on the left, document title on the right.
    Uses a 2-column borderless table for layout.
    """
    header = section.header
    # Clear the default empty paragraph
    for para in list(header.paragraphs):
        p = para._p
        p.getparent().remove(p)

    table = header.add_table(rows=1, cols=2, width=Inches(6.6))
    table.style = "Table Grid"
    # Remove all table borders
    tbl   = table._tbl
    tblPr = tbl.find(qn("w:tblPr")) or OxmlElement("w:tblPr")
    tblBdr = OxmlElement("w:tblBorders")
    for side in ("top","left","bottom","right","insideH","insideV"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"), "none")
        tblBdr.append(el)
    tblPr.append(tblBdr)

    left_cell  = table.rows[0].cells[0]
    right_cell = table.rows[0].cells[1]

    # Logo (left)
    left_para = left_cell.paragraphs[0]
    left_para.alignment = WD_ALIGN_PARAGRAPH.LEFT
    if _LOGO_PATH.exists():
        run = left_para.add_run()
        run.add_picture(str(_LOGO_PATH), height=Pt(22))
    else:
        run = left_para.add_run("●")
        run.font.color.rgb = TEAL
        run.font.size      = Pt(14)

    # Title (right)
    right_para = right_cell.paragraphs[0]
    right_para.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = right_para.add_run(doc_title)
    run.font.size      = Pt(8)
    run.font.color.rgb = MID_GREY
    run.italic         = True
    _set_run_font(run)

    # Thin separator line below the header table
    sep = header.add_paragraph()
    sep.paragraph_format.space_before = Pt(2)
    sep.paragraph_format.space_after  = Pt(0)
    _set_para_border_bottom(sep, color_hex="00878A", sz="6")


def _add_footer(section) -> None:
    """
    Running footer: confidentiality notice on the left, page number on the right.
    """
    footer = section.footer
    for para in list(footer.paragraphs):
        p = para._p
        p.getparent().remove(p)

    table = footer.add_table(rows=1, cols=2, width=Inches(6.6))
    table.style = "Table Grid"
    tbl   = table._tbl
    tblPr = tbl.find(qn("w:tblPr")) or OxmlElement("w:tblPr")
    tblBdr = OxmlElement("w:tblBorders")
    for side in ("top","left","bottom","right","insideH","insideV"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"), "none")
        tblBdr.append(el)
    tblPr.append(tblBdr)

    left_cell  = table.rows[0].cells[0]
    right_cell = table.rows[0].cells[1]

    # Separator line above footer
    sep = footer.add_paragraph()
    sep.paragraph_format.space_before = Pt(0)
    sep.paragraph_format.space_after  = Pt(2)
    _set_para_border_bottom(sep, color_hex="CCCCCC", sz="4")
    # Move separator before the table by re-inserting
    footer._element.remove(sep._p)
    footer._element.insert(0, sep._p)

    conf_para = left_cell.paragraphs[0]
    conf_para.alignment = WD_ALIGN_PARAGRAPH.LEFT
    conf_run = conf_para.add_run("CONFIDENTIAL – For intended recipient only")
    conf_run.font.size      = Pt(7)
    conf_run.font.color.rgb = MID_GREY
    conf_run.italic         = True
    _set_run_font(conf_run)

    # Page number field (right)
    page_para = right_cell.paragraphs[0]
    page_para.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    page_run = page_para.add_run("Page ")
    page_run.font.size      = Pt(7)
    page_run.font.color.rgb = MID_GREY
    _set_run_font(page_run)

    # Insert PAGE field
    fldChar1 = OxmlElement("w:fldChar")
    fldChar1.set(qn("w:fldCharType"), "begin")
    instrText = OxmlElement("w:instrText")
    instrText.text = "PAGE"
    fldChar2 = OxmlElement("w:fldChar")
    fldChar2.set(qn("w:fldCharType"), "end")
    r = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")
    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), "14")   # 7pt
    szCs = OxmlElement("w:szCs")
    szCs.set(qn("w:val"), "14")
    rPr.append(sz); rPr.append(szCs)
    r.append(rPr); r.append(fldChar1); r.append(instrText); r.append(fldChar2)
    page_para._p.append(r)

    of_run = page_para.add_run(" of ")
    of_run.font.size      = Pt(7)
    of_run.font.color.rgb = MID_GREY
    _set_run_font(of_run)

    fldChar1b = OxmlElement("w:fldChar")
    fldChar1b.set(qn("w:fldCharType"), "begin")
    instrText2 = OxmlElement("w:instrText")
    instrText2.text = "NUMPAGES"
    fldChar2b = OxmlElement("w:fldChar")
    fldChar2b.set(qn("w:fldCharType"), "end")
    r2 = OxmlElement("w:r")
    rPr2 = OxmlElement("w:rPr")
    sz2 = OxmlElement("w:sz"); sz2.set(qn("w:val"), "14")
    szCs2 = OxmlElement("w:szCs"); szCs2.set(qn("w:val"), "14")
    rPr2.append(sz2); rPr2.append(szCs2)
    r2.append(rPr2); r2.append(fldChar1b); r2.append(instrText2); r2.append(fldChar2b)
    page_para._p.append(r2)


# ═══════════════════════════════════════════════════════════════════════════════
# Cover page
# ═══════════════════════════════════════════════════════════════════════════════

def _add_cover_page(doc: Document, doc_title: str, client_name: str, project_name: str) -> None:
    """Full-page branded cover: logo, title, meta, date — then a page break."""

    # Top spacer
    for _ in range(5):
        sp = doc.add_paragraph()
        sp.paragraph_format.space_after = Pt(0)

    # Logo centred
    logo_para = doc.add_paragraph()
    logo_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    logo_para.paragraph_format.space_after = Pt(20)
    if _LOGO_PATH.exists():
        run = logo_para.add_run()
        run.add_picture(str(_LOGO_PATH), height=Pt(54))
    else:
        run = logo_para.add_run("●")
        run.font.size      = Pt(36)
        run.font.color.rgb = TEAL

    # Teal decorative bar
    bar = doc.add_paragraph()
    bar.alignment = WD_ALIGN_PARAGRAPH.CENTER
    bar.paragraph_format.space_before = Pt(0)
    bar.paragraph_format.space_after  = Pt(24)
    _set_para_border_bottom(bar, color_hex="00878A", sz="16")

    # Document title
    title_para = doc.add_paragraph()
    title_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_para.paragraph_format.space_after = Pt(8)
    tr = title_para.add_run(doc_title.upper())
    tr.bold           = True
    tr.font.size      = Pt(26)
    tr.font.color.rgb = NAVY
    _set_run_font(tr)

    # Subtitle / type
    sub_para = doc.add_paragraph()
    sub_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub_para.paragraph_format.space_after = Pt(32)
    sr = sub_para.add_run("Generated Document")
    sr.font.size      = Pt(11)
    sr.italic         = True
    sr.font.color.rgb = TEAL
    _set_run_font(sr)

    # Client · Project
    if client_name or project_name:
        meta_para = doc.add_paragraph()
        meta_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        meta_para.paragraph_format.space_after = Pt(6)
        label_r = meta_para.add_run("Client / Project")
        label_r.font.size      = Pt(8)
        label_r.font.color.rgb = MID_GREY
        label_r.italic         = True
        _set_run_font(label_r)

        val_para = doc.add_paragraph()
        val_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        val_para.paragraph_format.space_after = Pt(24)
        vr = val_para.add_run("  ·  ".join(filter(None, [client_name, project_name])))
        vr.bold           = True
        vr.font.size      = Pt(13)
        vr.font.color.rgb = NAVY
        _set_run_font(vr)

    # Date
    date_str  = datetime.now().strftime("%B %d, %Y")
    date_para = doc.add_paragraph()
    date_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    date_para.paragraph_format.space_after = Pt(0)
    dr = date_para.add_run(f"Generated on  {date_str}")
    dr.font.size      = Pt(9)
    dr.font.color.rgb = MID_GREY
    dr.italic         = True
    _set_run_font(dr)

    # Bottom decorative bar
    bar2 = doc.add_paragraph()
    bar2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    bar2.paragraph_format.space_before = Pt(32)
    bar2.paragraph_format.space_after  = Pt(0)
    _set_para_border_bottom(bar2, color_hex="00878A", sz="16")

    # Page break → body starts on next page
    _add_page_break(doc)


# ═══════════════════════════════════════════════════════════════════════════════
# Inline markdown parser
# ═══════════════════════════════════════════════════════════════════════════════

_INLINE_RE = re.compile(r'(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|__[^_]+__|_[^_]+_)')


def _apply_inline(para, text: str, base_size: int = 10) -> None:
    """
    Parse inline markdown (***bold+italic***, **bold**, *italic*, `code`,
    __bold__, _italic_) and add styled runs to *para*.
    """
    parts = _INLINE_RE.split(text)
    for part in parts:
        if not part:
            continue
        run = para.add_run()
        run.font.size      = Pt(base_size)
        run.font.color.rgb = DARK_TEXT
        _set_run_font(run)

        if (part.startswith("***") and part.endswith("***")) or \
           (part.startswith("___") and part.endswith("___")):
            run.text   = part[3:-3]
            run.bold   = True
            run.italic = True
        elif (part.startswith("**") and part.endswith("**")) or \
             (part.startswith("__") and part.endswith("__")):
            run.text = part[2:-2]
            run.bold = True
        elif (part.startswith("*") and part.endswith("*") and len(part) > 2) or \
             (part.startswith("_") and part.endswith("_") and len(part) > 2):
            run.text   = part[1:-1]
            run.italic = True
        elif part.startswith("`") and part.endswith("`"):
            run.text            = part[1:-1]
            run.font.name       = MONO_FONT
            run.font.size       = Pt(base_size - 1)
            run.font.color.rgb  = CODE_RED
        else:
            run.text = part


# ═══════════════════════════════════════════════════════════════════════════════
# Table builder
# ═══════════════════════════════════════════════════════════════════════════════

def _build_table(doc: Document, rows: list[list[str]]) -> None:
    if not rows:
        return

    ncols = max(len(r) for r in rows)
    # Pad short rows
    rows = [r + [""] * (ncols - len(r)) for r in rows]

    table = doc.add_table(rows=len(rows), cols=ncols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_autofit(table)

    for ri, row_data in enumerate(rows):
        is_header = ri == 0
        fill = TABLE_HEADER if is_header else (TABLE_ALT if ri % 2 == 0 else TABLE_WHITE)
        border_color = "3B4FCC" if is_header else "D0E4F7"

        for ci, cell_text in enumerate(row_data):
            cell = table.rows[ri].cells[ci]
            _set_cell_bg(cell, fill)
            _set_cell_borders(cell, border_color)
            _set_cell_valign(cell, "center")

            para = cell.paragraphs[0]
            para.paragraph_format.space_before = Pt(3)
            para.paragraph_format.space_after  = Pt(3)
            para.paragraph_format.left_indent  = Pt(4)
            para.paragraph_format.right_indent = Pt(4)

            if is_header:
                run = para.add_run(cell_text)
                run.bold           = True
                run.font.size      = Pt(9)
                run.font.color.rgb = WHITE
                _set_run_font(run)
            else:
                _apply_inline(para, cell_text, base_size=9)

    # Spacing after table
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(6)


# ═══════════════════════════════════════════════════════════════════════════════
# Horizontal rule
# ═══════════════════════════════════════════════════════════════════════════════

def _add_hr(doc: Document) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after  = Pt(4)
    _set_para_border_bottom(p, color_hex="C8D8E8", sz="4")


# ═══════════════════════════════════════════════════════════════════════════════
# Heading builder
# ═══════════════════════════════════════════════════════════════════════════════

def _add_heading(doc: Document, text: str, level: int) -> None:
    para = doc.add_paragraph()
    _keep_with_next(para)

    if level == 1:
        para.paragraph_format.space_before = Pt(18)
        para.paragraph_format.space_after  = Pt(4)
        _set_para_border_left(para, "00878A", "28")
        run = para.add_run(text.upper())
        run.bold           = True
        run.font.size      = Pt(14)
        run.font.color.rgb = NAVY
        _set_run_font(run)

    elif level == 2:
        para.paragraph_format.space_before = Pt(14)
        para.paragraph_format.space_after  = Pt(3)
        _set_para_border_left(para, "0EA5E9", "18")
        run = para.add_run(text)
        run.bold           = True
        run.font.size      = Pt(12)
        run.font.color.rgb = NAVY
        _set_run_font(run)

    elif level == 3:
        para.paragraph_format.space_before = Pt(10)
        para.paragraph_format.space_after  = Pt(2)
        run = para.add_run(text)
        run.bold           = True
        run.font.size      = Pt(11)
        run.font.color.rgb = TEAL
        _set_run_font(run)

    else:  # H4
        para.paragraph_format.space_before = Pt(8)
        para.paragraph_format.space_after  = Pt(2)
        run = para.add_run(text)
        run.bold           = True
        run.italic         = True
        run.font.size      = Pt(10)
        run.font.color.rgb = SLATE
        _set_run_font(run)


# ═══════════════════════════════════════════════════════════════════════════════
# Main Markdown → python-docx converter
# ═══════════════════════════════════════════════════════════════════════════════

def markdown_to_docx(
    markdown_text: str,
    doc_title: str,
    client_name: str = "",
    project_name: str = "",
) -> Document:
    """
    Convert *markdown_text* to a styled python-docx Document.
    Returns the Document object; caller must call .save().
    """
    doc = Document()

    # ── Page setup ────────────────────────────────────────────────────────────
    for section in doc.sections:
        section.page_width        = Inches(8.27)   # A4
        section.page_height       = Inches(11.69)
        section.top_margin        = Inches(1.1)
        section.bottom_margin     = Inches(1.0)
        section.left_margin       = Inches(1.2)
        section.right_margin      = Inches(1.2)
        section.header_distance   = Inches(0.4)
        section.footer_distance   = Inches(0.4)
        section.different_first_page_header_footer = True  # blank header/footer on cover

    # ── Cover page (first page — no running header/footer) ────────────────────
    _add_cover_page(doc, doc_title, client_name, project_name)

    # ── Add a second section for body pages (with header/footer) ─────────────
    # Insert a section break so header/footer only starts from page 2
    body_section = doc.add_section()
    body_section.page_width      = Inches(8.27)
    body_section.page_height     = Inches(11.69)
    body_section.top_margin      = Inches(1.1)
    body_section.bottom_margin   = Inches(1.0)
    body_section.left_margin     = Inches(1.2)
    body_section.right_margin    = Inches(1.2)
    body_section.header_distance = Inches(0.4)
    body_section.footer_distance = Inches(0.4)

    _add_header(body_section, doc_title)
    _add_footer(body_section)

    # ── Parse markdown body ───────────────────────────────────────────────────
    lines = markdown_text.split("\n")
    i     = 0
    pending_table_rows: list[list[str]] = []

    def flush_table():
        nonlocal pending_table_rows
        if pending_table_rows:
            _build_table(doc, pending_table_rows)
            pending_table_rows = []

    while i < len(lines):
        line    = lines[i]
        stripped = line.strip()

        # ── Markdown table row ────────────────────────────────────────────
        if stripped.startswith("|") and stripped.endswith("|"):
            if re.match(r"^\|[\s\-:|]+\|$", stripped):   # separator row
                i += 1
                continue
            cells = [c.strip() for c in stripped[1:-1].split("|")]
            pending_table_rows.append(cells)
            i += 1
            continue
        else:
            flush_table()

        # ── Horizontal rule ───────────────────────────────────────────────
        if re.match(r"^-{3,}$", stripped) or re.match(r"^={3,}$", stripped):
            _add_hr(doc)
            i += 1
            continue

        # ── Headings ──────────────────────────────────────────────────────
        hm = re.match(r"^(#{1,4})\s+(.*)", stripped)
        if hm:
            _add_heading(doc, hm.group(2).strip(), len(hm.group(1)))
            i += 1
            continue

        # ── Code block ────────────────────────────────────────────────────
        if stripped.startswith("```"):
            flush_table()
            code_lines: list[str] = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i])
                i += 1
            i += 1  # consume closing ```

            code_text = "\n".join(code_lines)
            para = doc.add_paragraph()
            para.paragraph_format.left_indent  = Inches(0.25)
            para.paragraph_format.right_indent = Inches(0.25)
            para.paragraph_format.space_before = Pt(6)
            para.paragraph_format.space_after  = Pt(6)
            _para_shade(para, "F3F4F6")
            run = para.add_run(code_text)
            run.font.name      = MONO_FONT
            run.font.size      = Pt(8.5)
            run.font.color.rgb = RGBColor(0x1F, 0x29, 0x37)
            continue

        # ── Blank line ────────────────────────────────────────────────────
        if not stripped:
            sp = doc.add_paragraph()
            sp.paragraph_format.space_after = Pt(2)
            i += 1
            continue

        # ── Nested bullet (two+ spaces / tab before - * +) ────────────────
        nested_ulm = re.match(r"^(\s{2,}|\t)[-*+]\s+(.*)", line)
        if nested_ulm:
            para = doc.add_paragraph(style="List Bullet 2")
            para.paragraph_format.space_after  = Pt(1)
            para.paragraph_format.left_indent  = Inches(0.55)
            _apply_inline(para, nested_ulm.group(2))
            i += 1
            continue

        # ── Unordered list ────────────────────────────────────────────────
        ulm = re.match(r"^[-*+]\s+(.*)", stripped)
        if ulm:
            para = doc.add_paragraph(style="List Bullet")
            para.paragraph_format.space_after  = Pt(2)
            para.paragraph_format.left_indent  = Inches(0.3)
            _apply_inline(para, ulm.group(1))
            i += 1
            continue

        # ── Nested ordered list ───────────────────────────────────────────
        nested_olm = re.match(r"^(\s{2,}|\t)\d+\.\s+(.*)", line)
        if nested_olm:
            para = doc.add_paragraph(style="List Number 2")
            para.paragraph_format.space_after  = Pt(1)
            para.paragraph_format.left_indent  = Inches(0.55)
            _apply_inline(para, nested_olm.group(2))
            i += 1
            continue

        # ── Ordered list ──────────────────────────────────────────────────
        olm = re.match(r"^\d+\.\s+(.*)", stripped)
        if olm:
            para = doc.add_paragraph(style="List Number")
            para.paragraph_format.space_after  = Pt(2)
            para.paragraph_format.left_indent  = Inches(0.3)
            _apply_inline(para, olm.group(1))
            i += 1
            continue

        # ── Blockquote ────────────────────────────────────────────────────
        bqm = re.match(r"^>\s?(.*)", stripped)
        if bqm:
            para = doc.add_paragraph()
            para.paragraph_format.left_indent  = Inches(0.4)
            para.paragraph_format.right_indent = Inches(0.4)
            para.paragraph_format.space_before = Pt(4)
            para.paragraph_format.space_after  = Pt(4)
            _set_para_border_left(para, "00878A", "16")
            _para_shade(para, "F0F9FF")
            _apply_inline(para, bqm.group(1), base_size=10)
            i += 1
            continue

        # ── Normal paragraph ──────────────────────────────────────────────
        para = doc.add_paragraph()
        para.paragraph_format.space_before = Pt(1)
        para.paragraph_format.space_after  = Pt(4)
        para.paragraph_format.line_spacing = Pt(14)
        _apply_inline(para, stripped)
        i += 1

    flush_table()
    return doc


# ═══════════════════════════════════════════════════════════════════════════════
# Public API
# ═══════════════════════════════════════════════════════════════════════════════

def export_artifact_as_pdf(
    markdown_text: str,
    doc_title: str,
    client_name: str = "",
    project_name: str = "",
) -> str:
    """
    Convert markdown_text → styled .docx → .pdf via LibreOffice headless.

    Returns the absolute path to the generated PDF.
    The caller MUST delete the file after streaming it to the client
    (use FastAPI BackgroundTask: background_tasks.add_task(os.remove, pdf_path)).

    Raises RuntimeError on LibreOffice failure / timeout / missing binary.
    """
    tmp_dir    = tempfile.mkdtemp(prefix="artifact_export_")
    safe_title = re.sub(r"[^\w\-]", "_", doc_title)[:60]
    docx_path  = os.path.join(tmp_dir, f"{safe_title}.docx")

    # 1. Build styled docx
    doc = markdown_to_docx(
        markdown_text=markdown_text,
        doc_title=doc_title,
        client_name=client_name,
        project_name=project_name,
    )
    doc.save(docx_path)
    logger.info(f"Intermediate docx saved: {docx_path}")

    # 2. Convert to PDF via LibreOffice headless
    try:
        result = subprocess.run(
            [
                "libreoffice",
                "--headless",
                "--convert-to", "pdf",
                "--outdir", tmp_dir,
                docx_path,
            ],
            capture_output=True,
            text=True,
            timeout=120,
            env={**os.environ, "HOME": tmp_dir},   # avoid LibreOffice lock-file conflicts
        )
        if result.returncode != 0:
            raise RuntimeError(
                f"LibreOffice conversion failed (exit {result.returncode}): "
                f"{result.stderr.strip() or result.stdout.strip()}"
            )
    except FileNotFoundError:
        raise RuntimeError(
            "LibreOffice is not installed. Install it with: apt-get install -y libreoffice"
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError("LibreOffice PDF conversion timed out (> 120 s).")

    pdf_path = os.path.join(tmp_dir, f"{safe_title}.pdf")
    if not os.path.exists(pdf_path):
        raise RuntimeError(
            "LibreOffice ran successfully but produced no PDF. "
            f"stdout: {result.stdout.strip()}  stderr: {result.stderr.strip()}"
        )

    # 3. Remove intermediate docx (keep tmp_dir; caller removes pdf via BackgroundTask)
    try:
        os.remove(docx_path)
    except Exception:
        pass

    logger.info(f"PDF exported: {pdf_path}")
    return pdf_path
