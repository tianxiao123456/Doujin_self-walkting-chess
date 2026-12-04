#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 docs/下载与游玩教程.md 生成为可直接分发的 Word 教程文档。

用法（在仓库根目录执行）：
    python docs/make-tutorial-docx.py

依赖：python-docx。脚本保持单文件、可重复执行，输出
    docs/僵顶之战-下载与游玩教程.docx
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

DOCS = Path(__file__).resolve().parent
SOURCE = DOCS / "下载与游玩教程.md"
OUTPUT = DOCS / "僵顶之战-下载与游玩教程.docx"

FONT = "Microsoft YaHei"
MONO = "Consolas"
INK = RGBColor(0x1F, 0x2A, 0x22)
GREEN = RGBColor(0x1B, 0x4D, 0x2B)
GREEN_DARK = RGBColor(0x12, 0x35, 0x1E)
GOLD = RGBColor(0x9A, 0x6A, 0x10)
GRAY = RGBColor(0x5B, 0x66, 0x5E)
CONTENT_WIDTH_CM = 16.6

IMAGE_WIDTHS = {
    "title.png": 15.8,
    "installer-welcome.png": 12.0,
    "installer-dir.png": 12.0,
    "installer-tasks.png": 12.0,
    "installer-ready.png": 12.0,
    "installer-progress.png": 12.0,
    "installer-finished.png": 12.0,
    "installed-game-start.png": 15.8,
    "installed-game-board.png": 15.8,
    "solo-setup.png": 15.8,
    "lan-modal.png": 15.8,
    "lan-lobby.png": 15.8,
    "ip-connect.png": 15.8,
    "android-offline-title.png": 7.6,
    "android-offline-game.png": 7.6,
}

INLINE_RE = re.compile(r"(\*\*.+?\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))")


# ———————————————————————— 通用排版辅助 ————————————————————————

def apply_font(run, name=FONT, size=None, bold=None, color=None, italic=None):
    run.font.name = name
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:ascii"), name)
    rfonts.set(qn("w:hAnsi"), name)
    rfonts.set(qn("w:eastAsia"), name)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic
    if color is not None:
        run.font.color.rgb = color
    return run


def shade(paragraph_or_cell, fill):
    el = paragraph_or_cell._element
    pr = el.get_or_add_pPr() if hasattr(el, "get_or_add_pPr") else el.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    pr.append(shd)


def add_inline(paragraph, text, size=10.5, color=INK, bold=False, font=FONT, italic=False):
    """把 **加粗**、`代码`、[文字](链接) 渲染成 runs。"""
    for part in INLINE_RE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            apply_font(paragraph.add_run(part[2:-2]), font, size, True, color, italic)
        elif part.startswith("`") and part.endswith("`") and len(part) > 2:
            apply_font(paragraph.add_run(part[1:-1]), MONO, size - 1.0, False, RGBColor(0x1B, 0x4D, 0x2B), italic)
        elif part.startswith("[") and "](" in part:
            label = part[1:part.index("](")]
            apply_font(paragraph.add_run(label), font, size, bold, color, italic)
        else:
            apply_font(paragraph.add_run(part), font, size, bold, color, italic)


def add_page_number(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(begin)
    run._r.append(instr)
    run._r.append(end)
    apply_font(run, FONT, 8.5, color=GRAY)


def set_cell_borders(cell, color="D6DED2", size=4):
    tc_pr = cell._element.get_or_add_tcPr()
    borders = OxmlElement("w:tcBorders")
    for edge in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), str(size))
        el.set(qn("w:color"), color)
        borders.append(el)
    tc_pr.append(borders)


def set_cell_width(cell, cm):
    cell.width = Cm(cm)
    tc_pr = cell._element.get_or_add_tcPr()
    tc_w = tc_pr.find(qn("w:tcW"))
    if tc_w is None:
        tc_w = OxmlElement("w:tcW")
        tc_pr.append(tc_w)
    tc_w.set(qn("w:w"), str(int(cm * 567)))
    tc_w.set(qn("w:type"), "dxa")


# ———————————————————————— 文档样式 ————————————————————————

def build_document() -> Document:
    doc = Document()

    section = doc.sections[0]
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.left_margin = Cm(2.2)
    section.right_margin = Cm(2.2)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(1.8)

    normal = doc.styles["Normal"]
    normal.font.name = FONT
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = INK
    rpr = normal.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:ascii"), FONT)
    rfonts.set(qn("w:hAnsi"), FONT)
    rfonts.set(qn("w:eastAsia"), FONT)
    pf = normal.paragraph_format
    pf.line_spacing = 1.35
    pf.space_after = Pt(6)

    for name, size, color, before, after in (
        ("Heading 1", 20, GREEN_DARK, 6, 10),
        ("Heading 2", 15, GREEN, 6, 8),
        ("Heading 3", 12, GOLD, 10, 5),
    ):
        style = doc.styles[name]
        style.font.name = FONT
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = color
        r = style.element.get_or_add_rPr()
        f = r.find(qn("w:rFonts"))
        if f is None:
            f = OxmlElement("w:rFonts")
            r.append(f)
        f.set(qn("w:ascii"), FONT)
        f.set(qn("w:hAnsi"), FONT)
        f.set(qn("w:eastAsia"), FONT)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    apply_font(footer.add_run("僵顶之战 · 下载与游玩教程　v1.7.0　·　第 "), FONT, 8.5, color=GRAY)
    add_page_number(footer)
    apply_font(footer.add_run(" 页"), FONT, 8.5, color=GRAY)

    core = doc.core_properties
    core.title = "僵顶之战 · 下载与游玩教程"
    core.subject = "v1.7.0 玩家向下载、安装、联机与上手教程"
    core.author = "天晓"
    core.comments = "由 docs/下载与游玩教程.md 生成"
    return doc


# ———————————————————————— Markdown 解析 ————————————————————————

def parse_blocks(lines):
    blocks = []
    i = 0
    n = len(lines)
    while i < n:
        line = lines[i].rstrip("\n")
        stripped = line.strip()

        if not stripped:
            i += 1
            continue
        if stripped == "---":
            blocks.append(("rule",))
            i += 1
            continue
        m = re.match(r"(#{1,3})\s+(.*)$", stripped)
        if m:
            blocks.append(("h", len(m.group(1)), m.group(2).strip()))
            i += 1
            continue
        m = re.match(r"!\[([^\]]*)\]\(([^)]+)\)\s*$", stripped)
        if m:
            blocks.append(("img", m.group(1), m.group(2)))
            i += 1
            continue
        if stripped.startswith("```"):
            lang = stripped[3:].strip()
            i += 1
            buf = []
            while i < n and not lines[i].strip().startswith("```"):
                buf.append(lines[i].rstrip("\n"))
                i += 1
            i += 1
            blocks.append(("code", lang, "\n".join(buf)))
            continue
        if stripped.startswith("|"):
            rows = []
            while i < n and lines[i].strip().startswith("|"):
                rows.append(lines[i].strip())
                i += 1
            blocks.append(("table", rows))
            continue
        if stripped.startswith(">"):
            buf = []
            while i < n and lines[i].strip().startswith(">"):
                seg = lines[i].strip()[1:].strip()
                if not seg:
                    if buf:
                        blocks.append(("quote", " ".join(buf)))
                        buf = []
                else:
                    buf.append(seg)
                i += 1
            if buf:
                blocks.append(("quote", " ".join(buf)))
            continue
        m = re.match(r"[-*]\s+(.*)$", stripped)
        if m:
            blocks.append(("bullet", m.group(1).strip()))
            i += 1
            continue
        m = re.match(r"(\d+)\.\s+(.*)$", stripped)
        if m:
            blocks.append(("number", m.group(1), m.group(2).strip()))
            i += 1
            continue
        blocks.append(("p", stripped))
        i += 1
    return blocks


def parse_table(rows):
    cells = []
    for row in rows:
        if re.match(r"^\|?\s*:?-{2,}", row.replace("|", "|").strip()):
            continue
        raw = row.strip().strip("|")
        parts = [p.strip() for p in raw.split("|")]
        cells.append(parts)
    return cells


# ———————————————————————— 渲染 ————————————————————————

def render_cover(doc, title):
    for _ in range(2):
        doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    apply_font(p.add_run(title), FONT, 30, True, GREEN_DARK)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    apply_font(p.add_run("下载与游玩教程"), FONT, 24, True, GREEN)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    apply_font(p.add_run("从下载文件开始，到装好、开一局、和朋友联机"), FONT, 11, False, GRAY)

    hero = DOCS / "title.png"
    if hero.exists():
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(10)
        p.add_run().add_picture(str(hero), width=Cm(15.8))


def render_cover_tail(doc):
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_before = Pt(18)
    spacer.add_run().add_break(WD_BREAK.PAGE)


def add_image(doc, alt, rel):
    path = DOCS / rel
    if not path.exists():
        p = doc.add_paragraph()
        add_inline(p, f"［缺失图片：{rel}］", 9, RGBColor(0xB0, 0x30, 0x30))
        return
    width = IMAGE_WIDTHS.get(rel, 15.0)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(str(path), width=Cm(width))
    if alt:
        cap = doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap.paragraph_format.space_after = Pt(10)
        apply_font(cap.add_run(alt), FONT, 8.5, False, GRAY)


def render_table(doc, rows):
    table_data = parse_table(rows)
    if not table_data:
        return
    cols = max(len(r) for r in table_data)
    table = doc.add_table(rows=0, cols=cols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"
    table.autofit = False
    col_width = CONTENT_WIDTH_CM / cols

    for r_idx, row in enumerate(table_data):
        row_obj = table.add_row()
        cells = row_obj.cells
        if r_idx == 0:
            tr_pr = row_obj._tr.get_or_add_trPr()
            header = OxmlElement("w:tblHeader")
            header.set(qn("w:val"), "true")
            tr_pr.append(header)
        is_header = r_idx == 0 and len(table_data) > 1 and (
            r_idx + 1 < len(table_data)
        )
        for c_idx in range(cols):
            text = row[c_idx] if c_idx < len(row) else ""
            cell = cells[c_idx]
            set_cell_width(cell, col_width)
            set_cell_borders(cell)
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(2)
            p.paragraph_format.line_spacing = 1.2
            if r_idx == 0:
                shade(cell, "1B4D2B")
                img = re.match(r"!\[([^\]]*)\]\(([^)]+)\)", text)
                if img:
                    cell_path = DOCS / img.group(2)
                    if cell_path.exists():
                        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                        p.add_run().add_picture(str(cell_path), width=Cm(min(col_width - 0.6, 7.6)))
                        continue
                add_inline(p, text, 9.5, RGBColor(0xFF, 0xFF, 0xFF), bold=True)
            else:
                if r_idx % 2 == 0:
                    shade(cell, "F3F6EE")
                img = re.match(r"!\[([^\]]*)\]\(([^)]+)\)", text)
                if img:
                    cell_path = DOCS / img.group(2)
                    if cell_path.exists():
                        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                        p.add_run().add_picture(str(cell_path), width=Cm(min(col_width - 0.6, 7.6)))
                        continue
                add_inline(p, text, 9.5)
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)


def render_code(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.5)
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(8)
    shade(p, "F2F4EE")
    lines = text.split("\n")
    for idx, line in enumerate(lines):
        run = p.add_run(line)
        apply_font(run, MONO, 9, color=RGBColor(0x1B, 0x4D, 0x2B))
        if idx < len(lines) - 1:
            run.add_break()


def render_quote(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.4)
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(8)
    shade(p, "F7F9F2")
    add_inline(p, text, 9.5, GRAY, italic=True)


def build_toc(doc, headings):
    p = doc.add_paragraph()
    apply_font(p.add_run("目录"), FONT, 18, True, GREEN_DARK)
    p.paragraph_format.space_after = Pt(14)
    for title in headings:
        item = doc.add_paragraph()
        item.paragraph_format.space_after = Pt(8)
        item.paragraph_format.left_indent = Cm(0.3)
        apply_font(item.add_run("· "), FONT, 12, False, GRAY)
        add_inline(item, title, 12, INK, bold=False)
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def main():
    if not SOURCE.exists():
        print(f"找不到 Markdown 源文件：{SOURCE}", file=sys.stderr)
        return 1

    lines = SOURCE.read_text(encoding="utf-8").splitlines()
    headings = []
    for line in lines:
        m = re.match(r"^##\s+(.*)$", line.strip())
        if m and m.group(1).strip() != "目录":
            headings.append(m.group(1).strip())

    blocks = parse_blocks(lines)
    doc = build_document()

    title = "僵顶之战"
    first = blocks[0] if blocks else None
    if first and first[0] == "h" and first[2]:
        title = first[2].split("·")[0].strip() if "·" in first[2] else first[2].strip()

    toc_idx = next(
        (i for i, b in enumerate(blocks) if b[0] == "h" and b[2] == "目录"),
        None,
    )
    intro_end = toc_idx if toc_idx is not None else 1

    # ——— 封面：标题 + 主图 + 版本/说明 ———
    render_cover(doc, title)
    for block in blocks[1:intro_end]:
        if block[0] == "quote":
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            add_inline(p, block[1], 10, GRAY)
        elif block[0] == "p":
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            add_inline(p, block[1], 10.5, INK)

    # ——— 目录页 ———
    render_cover_tail(doc)
    build_toc(doc, headings)

    # ——— 正文 ———
    body = list(blocks[intro_end + 1:]) if toc_idx is not None else list(blocks[1:])
    while body and body[0][0] in ("bullet", "number"):
        body.pop(0)

    first_section = True
    for block in body:
        kind = block[0]
        if kind == "h":
            level, text = block[1], block[2]
            if level == 2:
                first_section = False
                h = doc.add_heading(level=2)
                apply_font(h.add_run(text), FONT, 15, True, GREEN)
            elif level == 3:
                h = doc.add_heading(level=3)
                apply_font(h.add_run(text), FONT, 12, True, GOLD)
            else:
                h = doc.add_heading(level=2)
                apply_font(h.add_run(text), FONT, 15, True, GREEN)
            continue
        if kind == "img":
            add_image(doc, block[1], block[2])
        elif kind == "table":
            render_table(doc, block[1])
        elif kind == "code":
            render_code(doc, block[2])
        elif kind == "quote":
            render_quote(doc, block[1])
        elif kind == "bullet":
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.5)
            p.paragraph_format.first_line_indent = Cm(-0.4)
            p.paragraph_format.space_after = Pt(4)
            apply_font(p.add_run("• "), FONT, 10.5, True, GOLD)
            add_inline(p, block[1])
        elif kind == "number":
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.6)
            p.paragraph_format.first_line_indent = Cm(-0.45)
            p.paragraph_format.space_after = Pt(4)
            apply_font(p.add_run(f"{block[1]}. "), FONT, 10.5, True, GREEN)
            add_inline(p, block[2])
        elif kind == "p":
            p = doc.add_paragraph()
            p.paragraph_format.space_after = Pt(6)
            add_inline(p, block[1])
        elif kind == "rule":
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.space_after = Pt(6)
            p_pr = p._element.get_or_add_pPr()
            borders = OxmlElement("w:pBdr")
            bottom = OxmlElement("w:bottom")
            bottom.set(qn("w:val"), "single")
            bottom.set(qn("w:sz"), "6")
            bottom.set(qn("w:space"), "1")
            bottom.set(qn("w:color"), "D8E0D2")
            borders.append(bottom)
            p_pr.append(borders)

    doc.save(OUTPUT)
    print(f"已生成：{OUTPUT}（{OUTPUT.stat().st_size / 1024:.0f} KB）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
