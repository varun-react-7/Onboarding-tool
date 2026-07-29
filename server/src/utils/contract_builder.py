"""
contract_builder.py
===================
Assembles AI-generated contract JSON into a professional .docx document.

Design improvements:
  • Two-tone navy/teal colour scheme with accent bars on headings
  • Proper Heading styles with colour and spacing
  • Styled tables with alternating row shading for deliverables / payment schedule
  • Section number badges embedded via run formatting
  • Clean signatory block with ruled lines
  • Consistent 10pt body font throughout
  • Optional client letterhead background (PDF or DOCX, page 1 as PNG watermark)
"""

import os
import json
import logging
import subprocess
from pathlib import Path
from typing import Dict, Any, List, Optional

from docx import Document
from docx.shared import Inches, Pt, RGBColor, Cm, Emu
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

logger = logging.getLogger("contract_builder")

_STORAGE_ROOT = Path(os.environ.get("STORAGE_PATH", "/app/uploads"))
ASSETS_PATH   = _STORAGE_ROOT / "contracts"
LOGO_PATH      = ASSETS_PATH / "company_logo.png"
SIGNATURE_PATH = ASSETS_PATH / "ceo_signature.png"
TEMPLATE_PATH  = Path(__file__).parent.parent / "assets" / "contracts" / "letterhead_template.docx"

# ── Brand colours ─────────────────────────────────────────────────────────────
NAVY      = RGBColor(0x1A, 0x1A, 0x4E)   # section headings
TEAL      = RGBColor(0x00, 0x87, 0x8A)   # accent bar, table header bg text
LIGHT_BG  = RGBColor(0xF0, 0xF8, 0xFF)   # alternating table row fill
MID_GREY  = RGBColor(0x55, 0x55, 0x77)   # sub-text / reference line
DARK_TEXT = RGBColor(0x1C, 0x1C, 0x1C)   # body text
WHITE     = RGBColor(0xFF, 0xFF, 0xFF)


# ── XML helpers ───────────────────────────────────────────────────────────────

def _set_cell_bg(cell, hex_color: str) -> None:
    """Set table cell background shading."""
    tc   = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd  = OxmlElement("w:shd")
    shd.set(qn("w:val"),   "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"),  hex_color)
    tcPr.append(shd)


def _set_cell_border(cell, sides=("top", "left", "bottom", "right"),
                     color="D0D0D0", sz="4") -> None:
    tc   = cell._tc
    tcPr = tc.get_or_add_tcPr()
    tcBorders = tcPr.find(qn("w:tcBorders"))
    if tcBorders is None:
        tcBorders = OxmlElement("w:tcBorders")
        tcPr.append(tcBorders)
    for side in sides:
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"),   "single")
        el.set(qn("w:sz"),    sz)
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), color)
        tcBorders.append(el)


def _remove_cell_borders(cell) -> None:
    for side in ("top", "left", "bottom", "right", "insideH", "insideV"):
        tc   = cell._tc
        tcPr = tc.get_or_add_tcPr()
        tcBorders = tcPr.find(qn("w:tcBorders"))
        if tcBorders is None:
            tcBorders = OxmlElement("w:tcBorders")
            tcPr.append(tcBorders)
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"), "none")
        tcBorders.append(el)


def _add_paragraph_border_bottom(para, color="CCCCCC", sz="6") -> None:
    """Add a thin bottom border to a paragraph (used as a section divider)."""
    pPr   = para._p.get_or_add_pPr()
    pBdr  = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"),   "single")
    bottom.set(qn("w:sz"),    sz)
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), color)
    pBdr.append(bottom)
    pPr.append(pBdr)


# ── Typography helpers ────────────────────────────────────────────────────────

def _safe_str(value: Any, default: str = "N/A") -> str:
    return str(value).strip() if value not in (None, "", [], {}) else default


def _section_heading(doc: Document, number: str, title: str) -> None:
    """
    Render a section heading: teal left border accent + navy bold text.
    e.g.  "1.  PARTIES"
    """
    para = doc.add_paragraph()
    para.paragraph_format.space_before = Pt(14)
    para.paragraph_format.space_after  = Pt(4)

    # Left accent bar via paragraph left border
    pPr  = para._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    left = OxmlElement("w:left")
    left.set(qn("w:val"),   "single")
    left.set(qn("w:sz"),    "24")         # 3pt thick
    left.set(qn("w:space"), "6")
    left.set(qn("w:color"), "00878A")     # teal
    pBdr.append(left)
    pPr.append(pBdr)

    run = para.add_run(f"{number}.  {title.upper()}")
    run.bold            = True
    run.font.size       = Pt(12)
    run.font.color.rgb  = NAVY


def _divider(doc: Document) -> None:
    """Thin teal horizontal rule paragraph."""
    para = doc.add_paragraph()
    para.paragraph_format.space_before = Pt(6)
    para.paragraph_format.space_after  = Pt(6)
    _add_paragraph_border_bottom(para, color="00878A", sz="4")


def _key_value(doc: Document, label: str, value: str, indent: bool = False) -> None:
    para = doc.add_paragraph()
    if indent:
        para.paragraph_format.left_indent = Inches(0.3)
    para.paragraph_format.space_before = Pt(1)
    para.paragraph_format.space_after  = Pt(1)

    run_label = para.add_run(f"{label}:  ")
    run_label.bold            = True
    run_label.font.size       = Pt(10)
    run_label.font.color.rgb  = NAVY

    run_val = para.add_run(str(value))
    run_val.font.size      = Pt(10)
    run_val.font.color.rgb = DARK_TEXT


def _body_paragraph(doc: Document, text: str, indent: bool = False) -> None:
    para = doc.add_paragraph(text)
    para.paragraph_format.space_before = Pt(2)
    para.paragraph_format.space_after  = Pt(4)
    if indent:
        para.paragraph_format.left_indent = Inches(0.3)
    for run in para.runs:
        run.font.size      = Pt(10)
        run.font.color.rgb = DARK_TEXT


def _bullet_item(doc: Document, text: str) -> None:
    para = doc.add_paragraph(style="List Bullet")
    para.paragraph_format.space_after  = Pt(2)
    para.paragraph_format.left_indent  = Inches(0.3)
    run = para.add_run(str(text))
    run.font.size      = Pt(10)
    run.font.color.rgb = DARK_TEXT


# ── Styled Table ──────────────────────────────────────────────────────────────

def _styled_table(doc: Document, headers: List[str], rows: List[List[str]]) -> None:
    """
    Create a professional table with:
      • Navy header row with white bold text
      • Alternating light-blue / white row shading
      • Subtle grey borders
    """
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style     = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.LEFT

    # Header row
    hdr_cells = table.rows[0].cells
    for i, hdr_text in enumerate(headers):
        cell = hdr_cells[i]
        _set_cell_bg(cell, "1A1A4E")
        _set_cell_border(cell, color="1A1A4E")
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        para = cell.paragraphs[0]
        para.alignment = WD_ALIGN_PARAGRAPH.LEFT
        run = para.add_run(hdr_text)
        run.bold           = True
        run.font.size      = Pt(9)
        run.font.color.rgb = WHITE

    # Data rows
    for row_idx, row_data in enumerate(rows):
        row_cells = table.rows[row_idx + 1].cells
        bg = "F0F8FF" if row_idx % 2 == 0 else "FFFFFF"
        for col_idx, cell_text in enumerate(row_data):
            cell = row_cells[col_idx]
            _set_cell_bg(cell, bg)
            _set_cell_border(cell, color="D0D0D0", sz="4")
            para = cell.paragraphs[0]
            run  = para.add_run(str(cell_text))
            run.font.size      = Pt(9)
            run.font.color.rgb = DARK_TEXT

    doc.add_paragraph()  # spacing after table


# ── Logo / Header ─────────────────────────────────────────────────────────────

def _add_logo_to_header(doc: Document) -> None:
    if not LOGO_PATH.exists():
        return
    try:
        section = doc.sections[0]
        header  = section.header
        header.is_linked_to_previous = False
        p = header.paragraphs[0] if header.paragraphs else header.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        run = p.add_run()
        run.add_picture(str(LOGO_PATH), width=Inches(1.4))
    except Exception as exc:
        logger.warning(f"Could not embed logo in header: {exc}")


# ── Letterhead Background ──────────────────────────────────────────────────────

def _add_letterhead_background(doc: Document, letterhead_png: Path) -> None:
    """
    Embed the letterhead PNG as a behind-text watermark on every page using
    a background image in the header.  The image is sized to full A4 page
    dimensions (8.27 × 11.69 in) so it covers the entire page area.

    Implementation: We place the image inside the document header with
    absolute positioning (floating picture anchored to page), so it appears
    on every page behind the text content.
    """
    try:
        from docx.oxml.ns import nsmap
        from lxml import etree
        import copy

        # ── Page size: default A4 ────────────────────────────────────────
        PAGE_W_EMU = int(8.27  * 914400)   # 8.27 inches in EMU
        PAGE_H_EMU = int(11.69 * 914400)   # 11.69 inches in EMU

        # Try to read actual page dimensions from first section
        section = doc.sections[0]
        try:
            PAGE_W_EMU = section.page_width.emu  if section.page_width  else PAGE_W_EMU
            PAGE_H_EMU = section.page_height.emu if section.page_height else PAGE_H_EMU
        except Exception:
            pass

        # ── Add image to document relationship ──────────────────────────
        header = section.header
        header.is_linked_to_previous = False

        # ── CRITICAL FIX: add image to HEADER PART relationships, not doc.part ──
        # doc.part.get_or_add_image() scopes the rId to document.xml.
        # The drawing XML lives in header1.xml which has its OWN .rels file.
        # Using a doc.part rId inside header XML = broken image (silent failure).
        IMAGE_RT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"
        from docx.opc.part import Part as OpcPart
        from docx.opc.packuri import PackURI

        header_part = header.part
        img_bytes   = letterhead_png.read_bytes()
        img_part    = OpcPart(PackURI("/word/media/letterhead_bg.png"), "image/png", img_bytes)
        rId         = header_part.relate_to(img_part, IMAGE_RT)

        # Unique IDs
        import random
        draw_id  = random.randint(1000, 9999)
        shape_id = random.randint(1000, 9999)

        WML = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        WP  = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
        A   = "http://schemas.openxmlformats.org/drawingml/2006/main"
        PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture"
        R   = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

        xml_str = (
            f'<w:p xmlns:w="{WML}">'
            f'<w:r><w:rPr/>'
            f'<w:drawing>'
            f'<wp:anchor xmlns:wp="{WP}" distT="0" distB="0" distL="0" distR="0" '
            f'simplePos="0" relativeHeight="251658240" behindDoc="1" locked="1" '
            f'layoutInCell="1" allowOverlap="0">'
            f'<wp:simplePos x="0" y="0"/>'
            f'<wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>'
            f'<wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>'
            f'<wp:extent cx="{PAGE_W_EMU}" cy="{PAGE_H_EMU}"/>'
            f'<wp:effectExtent l="0" t="0" r="0" b="0"/>'
            f'<wp:wrapNone/>'
            f'<wp:docPr id="{draw_id}" name="LetterheadBG_{draw_id}"/>'
            f'<wp:cNvGraphicFramePr>'
            f'<a:graphicFrameLocks xmlns:a="{A}" noChangeAspect="1"/>'
            f'</wp:cNvGraphicFramePr>'
            f'<a:graphic xmlns:a="{A}">'
            f'<a:graphicData uri="{PIC}">'
            f'<pic:pic xmlns:pic="{PIC}">'
            f'<pic:nvPicPr>'
            f'<pic:cNvPr id="{shape_id}" name="LetterheadImg_{shape_id}"/>'
            f'<pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr>'
            f'</pic:nvPicPr>'
            f'<pic:blipFill>'
            f'<a:blip xmlns:r="{R}" r:embed="{rId}" cstate="print"/>'
            f'<a:stretch><a:fillRect/></a:stretch>'
            f'</pic:blipFill>'
            f'<pic:spPr bwMode="auto">'
            f'<a:xfrm><a:off x="0" y="0"/><a:ext cx="{PAGE_W_EMU}" cy="{PAGE_H_EMU}"/></a:xfrm>'
            f'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
            f'<a:noFill/>'
            f'</pic:spPr>'
            f'</pic:pic>'
            f'</a:graphicData>'
            f'</a:graphic>'
            f'</wp:anchor>'
            f'</w:drawing>'
            f'</w:r>'
            f'</w:p>'
        )

        new_p = etree.fromstring(xml_str)

        # Insert as first element in header so it underlies all content
        header_elem = header._element
        header_elem.insert(0, new_p)

        logger.info(f"Letterhead background embedded (rId={rId}) from: {letterhead_png}")

    except Exception as exc:
        logger.error(f"Could not embed letterhead background: {exc}", exc_info=True)


# ── Section Builders ──────────────────────────────────────────────────────────

def _build_parties_section(doc: Document, data: Dict[str, Any], company_config: Dict[str, str]) -> None:
    _section_heading(doc, "1", "Parties")

    parties = data.get("parties", {})
    if not isinstance(parties, dict):
        parties = {}
    agency = parties.get("agency", {})
    if not isinstance(agency, dict):
        agency = {}
    client = parties.get("client", {})
    if not isinstance(client, dict):
        client = {}

    # Agency block
    sub = doc.add_paragraph()
    sub.paragraph_format.space_before = Pt(6)
    sub.paragraph_format.space_after  = Pt(2)
    r = sub.add_run("Agency / Service Provider")
    r.bold = True; r.font.size = Pt(10); r.font.color.rgb = TEAL

    _key_value(doc, "Company",  _safe_str(agency.get("name") or company_config.get("contract_company_name")), indent=True)
    _key_value(doc, "Address",  _safe_str(agency.get("address") or company_config.get("contract_company_address")), indent=True)
    _key_value(doc, "Email",    _safe_str(agency.get("email") or company_config.get("contract_company_email")), indent=True)
    _key_value(doc, "Phone",    _safe_str(agency.get("phone") or company_config.get("contract_company_phone")), indent=True)

    doc.add_paragraph()

    # Client block
    sub2 = doc.add_paragraph()
    sub2.paragraph_format.space_before = Pt(4)
    sub2.paragraph_format.space_after  = Pt(2)
    r2 = sub2.add_run("Client")
    r2.bold = True; r2.font.size = Pt(10); r2.font.color.rgb = TEAL

    _key_value(doc, "Name",    _safe_str(client.get("name")), indent=True)
    _key_value(doc, "Address", _safe_str(client.get("address")), indent=True)
    _key_value(doc, "Email",   _safe_str(client.get("email")), indent=True)
    _key_value(doc, "Phone",   _safe_str(client.get("phone")), indent=True)

    _divider(doc)


def _build_timeline_section(doc: Document, data: Dict[str, Any]) -> None:
    _section_heading(doc, "2", "Project Timeline")

    timeline = data.get("timeline", {})
    if not isinstance(timeline, dict):
        timeline = {}

    _key_value(doc, "Effective Date", _safe_str(data.get("effective_date")))
    _key_value(doc, "Start Date",     _safe_str(timeline.get("start_date")))
    _key_value(doc, "End Date",       _safe_str(timeline.get("end_date")))
    dur = _safe_str(timeline.get("duration_weeks"), "TBD")
    _key_value(doc, "Duration",       f"{dur} weeks")

    _divider(doc)


def _build_scope_section(doc: Document, data: Dict[str, Any]) -> None:
    _section_heading(doc, "3", "Scope of Work")

    summary = data.get("project_summary", "")
    if summary:
        _body_paragraph(doc, _safe_str(summary))

    scope = data.get("scope_of_work") or []
    if isinstance(scope, str):
        scope = [scope]
    for item in scope:
        _bullet_item(doc, str(item))

    if not scope and not summary:
        _body_paragraph(doc, "Scope to be defined in a mutually agreed Statement of Work (SOW).")

    _divider(doc)


def _build_deliverables_section(doc: Document, data: Dict[str, Any]) -> None:
    _section_heading(doc, "4", "Deliverables")

    deliverables = data.get("deliverables") or []
    if isinstance(deliverables, str):
        deliverables = []

    if deliverables:
        rows = [
            [_safe_str(d.get("name")), _safe_str(d.get("due_date")), _safe_str(d.get("description"))]
            for d in deliverables
        ]
        _styled_table(doc, ["Deliverable", "Due Date", "Description"], rows)
    else:
        _body_paragraph(doc, "Deliverables to be agreed upon by both parties in a separate SOW.")

    _divider(doc)


def _build_payment_section(doc: Document, data: Dict[str, Any]) -> None:
    _section_heading(doc, "5", "Payment Terms")

    payment = data.get("payment", {})
    if not isinstance(payment, dict):
        logger.warning(f"contract_builder: 'payment' is not a dict ({type(payment).__name__!r}), skipping.")
        payment = {}

    model_type = payment.get("model_type")

    if not model_type or str(model_type).lower() in ("none", "n/a", ""):
        _body_paragraph(
            doc,
            "No specific pricing model, total amount, or milestone payment schedule is defined under this "
            "Agreement. Billing and payment terms, if any, will be structured and executed under separate, "
            "mutually agreed-upon Statements of Work (SOWs) or project addenda."
        )
        _divider(doc)
        return

    _key_value(doc, "Pricing Model",         _safe_str(payment.get("model_type")))
    _key_value(doc, "Currency",              _safe_str(payment.get("currency"), "INR"))
    _key_value(doc, "Total Amount",          _safe_str(payment.get("total_amount")))
    tax_label = _safe_str(payment.get("tax_label"), "GST")
    tax_rate  = _safe_str(payment.get("tax_rate"),  "18")
    _key_value(doc, "Tax",                   f"{tax_label} @ {tax_rate}%")
    penalty   = _safe_str(payment.get("late_payment_penalty_percent"), "2")
    _key_value(doc, "Late Payment Penalty",  f"{penalty}% per month on outstanding balance")

    schedule = payment.get("schedule") or []
    if schedule:
        sub = doc.add_paragraph()
        sub.paragraph_format.space_before = Pt(8)
        sub.paragraph_format.space_after  = Pt(2)
        r = sub.add_run("Payment Schedule")
        r.bold = True; r.font.size = Pt(10); r.font.color.rgb = TEAL

        rows = [
            [_safe_str(s.get("milestone")), _safe_str(s.get("amount")), _safe_str(s.get("due"))]
            for s in schedule
        ]
        _styled_table(doc, ["Milestone", "Amount", "Due Date"], rows)

    _divider(doc)


def _build_clauses_section(doc: Document, data: Dict[str, Any]) -> None:
    _section_heading(doc, "6", "Legal Clauses")

    clauses = data.get("clauses") or []
    if isinstance(clauses, str):
        clauses = []

    for i, clause in enumerate(clauses, start=1):
        title = _safe_str(clause.get("title"))
        body  = _safe_str(clause.get("body"))

        # Sub-section label
        sub = doc.add_paragraph()
        sub.paragraph_format.space_before = Pt(8)
        sub.paragraph_format.space_after  = Pt(2)
        r = sub.add_run(f"6.{i}  {title}")
        r.bold = True; r.font.size = Pt(10); r.font.color.rgb = NAVY

        _body_paragraph(doc, body, indent=True)

    if not clauses:
        _body_paragraph(doc, "No legal clauses have been specified for this agreement.")

    _divider(doc)


def _build_additional_terms_section(doc: Document, data: Dict[str, Any]) -> None:
    terms = data.get("additional_terms", "")
    if isinstance(terms, list):
        terms = "\n".join(str(t) for t in terms)
    elif not isinstance(terms, str):
        terms = str(terms) if terms is not None else ""

    if not terms.strip():
        return

    _section_heading(doc, "7", "Additional Terms")
    _body_paragraph(doc, terms)
    _divider(doc)


def _build_signatories_section(doc: Document, data: Dict[str, Any], include_signature: bool = True) -> None:
    _section_heading(doc, "8", "Signatories")

    intro = doc.add_paragraph(
        "IN WITNESS WHEREOF the parties hereto have executed this Agreement as of the date first written above."
    )
    intro.paragraph_format.space_after = Pt(12)
    for run in intro.runs:
        run.font.size = Pt(10); run.font.color.rgb = DARK_TEXT

    signatories = data.get("signatories") or []
    if isinstance(signatories, str):
        signatories = []

    agency_sig = next((s for s in signatories if "agency" in s.get("role", "").lower()), {})
    client_sig = next((s for s in signatories if "client" in s.get("role", "").lower()), {})

    # Two-column signatory table (borderless)
    table = doc.add_table(rows=6, cols=2)
    table.style = "Table Grid"

    # Remove all borders
    for row in table.rows:
        for cell in row.cells:
            _remove_cell_borders(cell)

    def _write_cell(row_idx: int, col_idx: int, text: str,
                    bold: bool = False, color: RGBColor = DARK_TEXT, size: int = 10) -> None:
        cell = table.rows[row_idx].cells[col_idx]
        para = cell.paragraphs[0]
        run  = para.add_run(text)
        run.bold           = bold
        run.font.size      = Pt(size)
        run.font.color.rgb = color

    # Row 0 — role labels
    _write_cell(0, 0, _safe_str(agency_sig.get("role"), "Agency Representative"), bold=True, color=TEAL)
    _write_cell(0, 1, _safe_str(client_sig.get("role"), "Client Representative"), bold=True, color=TEAL)

    # Row 1 — signature image or blank line
    sig_cell = table.rows[1].cells[0]
    if include_signature and SIGNATURE_PATH.exists():
        try:
            p   = sig_cell.paragraphs[0]
            run = p.add_run()
            run.add_picture(str(SIGNATURE_PATH), width=Inches(1.8))
        except Exception as exc:
            logger.warning(f"Could not embed CEO signature: {exc}")
            sig_cell.paragraphs[0].add_run("_" * 30)
    else:
        sig_cell.paragraphs[0].add_run("_" * 30)

    # Client signature line
    table.rows[1].cells[1].paragraphs[0].add_run("_" * 30)

    # Row 2 — names
    _write_cell(2, 0, _safe_str(agency_sig.get("name")), bold=True)
    _write_cell(2, 1, _safe_str(client_sig.get("name")), bold=True)

    # Row 3 — titles
    _write_cell(3, 0, _safe_str(agency_sig.get("title"), "CEO"), color=MID_GREY)
    _write_cell(3, 1, _safe_str(client_sig.get("title")), color=MID_GREY)

    # Row 4 — spacer
    # Row 5 — date placeholders
    _write_cell(5, 0, "Date: _______________________", color=MID_GREY)
    _write_cell(5, 1, "Date: _______________________", color=MID_GREY)


# ── Cover page / title block ──────────────────────────────────────────────────

def _build_cover(doc: Document, contract_data: Dict[str, Any]) -> None:
    # Main title
    title_para = doc.add_paragraph()
    title_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_para.paragraph_format.space_before = Pt(8)
    title_para.paragraph_format.space_after  = Pt(4)
    title_run = title_para.add_run("IT SERVICES AGREEMENT")
    title_run.bold           = True
    title_run.font.size      = Pt(22)
    title_run.font.color.rgb = NAVY

    # Teal underline bar
    bar_para = doc.add_paragraph()
    bar_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    bar_para.paragraph_format.space_before = Pt(0)
    bar_para.paragraph_format.space_after  = Pt(2)
    _add_paragraph_border_bottom(bar_para, color="00878A", sz="12")

    # Reference line
    ref = _safe_str(contract_data.get("contract_reference"), "CONTRACT")
    ref_para = doc.add_paragraph()
    ref_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    ref_para.paragraph_format.space_after = Pt(16)
    ref_run = ref_para.add_run(f"Reference: {ref}")
    ref_run.font.size      = Pt(9)
    ref_run.font.color.rgb = MID_GREY
    ref_run.italic         = True


# ── Public API ────────────────────────────────────────────────────────────────

def build_contract(
    contract_data: Dict[str, Any],
    company_config: Dict[str, str],
    output_dir: str = "/contracts",
    include_signature: bool = True,
    letterhead_path: Optional[Path] = None,
) -> str:
    """
    Build a professional .docx contract from AI-generated JSON + company config.

    Args:
        contract_data:     AI-generated contract JSON dict.
        company_config:    Company configuration from DB.
        output_dir:        Directory to save the generated .docx file.
        include_signature: Whether to embed the CEO signature image.
        letterhead_path:   Optional path to a client letterhead file (PDF or DOCX).
                           When provided, its first page is rendered as a full-page
                           background image behind all contract content.

    Returns:
        Absolute path of the saved .docx file.
    """
    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    if TEMPLATE_PATH.exists():
        doc = Document(str(TEMPLATE_PATH))
        for para in doc.paragraphs:
            if "{{CONTRACT_CONTENT}}" in para.text:
                para.clear()
    else:
        doc = Document()

    # Page margins — when letterhead is used, increase top/bottom margins
    # so contract text doesn't overlap with letterhead header/footer art.
    has_letterhead = letterhead_path is not None and Path(letterhead_path).exists()
    top_margin    = Inches(1.6) if has_letterhead else Inches(1)
    bottom_margin = Inches(1.4) if has_letterhead else Inches(1)

    for section in doc.sections:
        section.top_margin    = top_margin
        section.bottom_margin = bottom_margin
        section.left_margin   = Inches(1.2)
        section.right_margin  = Inches(1.2)

    # ── Letterhead background ────────────────────────────────────────────────
    if has_letterhead:
        from src.utils.letterhead_processor import get_letterhead_png
        letterhead_png = get_letterhead_png(Path(letterhead_path))
        if letterhead_png and letterhead_png.exists():
            _add_letterhead_background(doc, letterhead_png)
            logger.info(f"Letterhead applied from: {letterhead_path}")
        else:
            logger.error(
                f"Letterhead PNG conversion FAILED for '{letterhead_path}'. "
                f"Check that poppler-utils is installed in the container (pdftoppm must be available). "
                f"Continuing without letterhead."
            )
            # Fall back to logo
            _add_logo_to_header(doc)
    else:
        # Only add company logo to header when no letterhead is used
        _add_logo_to_header(doc)

    _build_cover(doc, contract_data)

    _build_parties_section(doc, contract_data, company_config)
    _build_timeline_section(doc, contract_data)
    _build_scope_section(doc, contract_data)
    _build_deliverables_section(doc, contract_data)
    _build_payment_section(doc, contract_data)
    _build_clauses_section(doc, contract_data)
    _build_additional_terms_section(doc, contract_data)
    _build_signatories_section(doc, contract_data, include_signature)

    from datetime import datetime
    import re

    def _slugify(text: str) -> str:
        text = str(text).strip().lower()
        text = re.sub(r'[^a-z0-9]+', '-', text)
        return text.strip('-')[:30]

    client_name  = _slugify(contract_data.get('parties', {}).get('client', {}).get('name', 'client'))
    project_name = _slugify(company_config.get('project_name', '') or contract_data.get('project_name', '') or 'project')
    timestamp    = datetime.now().strftime('%Y%m%d-%H%M%S')
    filename     = f"{client_name}-{project_name}-contract-{timestamp}.docx"
    file_path = str(out_path / filename)
    doc.save(file_path)
    logger.info(f"Contract saved: {file_path}")
    return file_path


def convert_to_pdf(docx_path: str) -> str:
    """Convert a .docx file to PDF using LibreOffice headless."""
    from fastapi import HTTPException

    docx_path_obj = Path(docx_path)
    if not docx_path_obj.exists():
        raise HTTPException(status_code=404, detail="DOCX file not found on disk.")

    output_dir = str(docx_path_obj.parent)
    try:
        result = subprocess.run(
            ["libreoffice", "--headless", "--convert-to", "pdf", "--outdir", output_dir, str(docx_path_obj)],
            capture_output=True,
            text=True,
            timeout=120,
        )
        if result.returncode != 0:
            logger.error(f"LibreOffice conversion failed: {result.stderr}")
            raise HTTPException(status_code=500, detail="PDF generation failed. DOCX is available for download.")
    except FileNotFoundError:
        raise HTTPException(status_code=500, detail="PDF generation failed. DOCX is available for download.")
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=500, detail="PDF generation timed out. DOCX is available for download.")

    pdf_path = str(docx_path_obj.with_suffix(".pdf"))
    if not Path(pdf_path).exists():
        raise HTTPException(status_code=500, detail="PDF generation failed. DOCX is available for download.")
    return pdf_path
