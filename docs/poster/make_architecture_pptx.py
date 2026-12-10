"""Exports the poster architecture as an editable one-slide PowerPoint.

Usage: python make_architecture_pptx.py OUT.pptx
Every box, text, circle and arrow from make_architecture.py becomes a native shape; the tilted
phone mockup (which PowerPoint cannot draw) is rendered to a PNG with headless Edge.
"""

import os
import runpy
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from lxml import etree
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_LINE
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

HERE = Path(__file__).resolve().parent
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
FONT = "Inter"
PX = 9525  # EMU per CSS pixel (96 dpi)
PHONE_BOX = (20, 160, 330, 580)  # x, y, w, h of the phone picture in poster pixels

g = runpy.run_path(str(HERE / "make_architecture.py"), run_name="poster")
W, H, OPS, out, PHONE = g["W"], g["H"], g["OPS"], g["out"], g["PHONE"]


def px(v):
    return Emu(int(round(v * PX)))


def color(hex_):
    """'#RRGGBB' or '#RRGGBBAA' -> (RGBColor, alpha 0-1)."""
    h = hex_.lstrip("#")
    alpha = int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
    return RGBColor.from_string(h[:6].upper()), alpha


def set_alpha(fill_fmt, alpha):
    if alpha >= 1:
        return
    srgb = fill_fmt._xPr.find(".//" + qn("a:srgbClr"))
    if srgb is not None:
        a = etree.SubElement(srgb, qn("a:alpha"))
        a.set("val", str(int(alpha * 100000)))


def hero_fill(shape):
    shape.fill.gradient()
    shape.fill.gradient_angle = 45
    stops = shape.fill.gradient_stops
    stops[0].color.rgb = RGBColor.from_string("F07AA0")
    stops[1].color.rgb = RGBColor.from_string("E0457B")


def render_phone(path):
    x, y, w, h = PHONE_BOX
    defs = out[2 : out.index("</defs>") + 1]  # gradients and the phone shadow filter
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" width="{w}" '
        f'height="{h}" font-family="{g["FONT"]}">' + "".join(defs) + "".join(out[PHONE[0] : PHONE[1]]) + "</svg>"
    )
    page = Path(path).with_suffix(".html")
    page.write_text(
        '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}'
        f"svg{{display:block}}</style>{svg}",
        encoding="utf-8",
    )
    profile = tempfile.mkdtemp(prefix="edge-")
    subprocess.run(
        [EDGE, "--headless=new", "--disable-gpu", f"--user-data-dir={profile}",
         "--default-background-color=00000000", "--hide-scrollbars", "--force-device-scale-factor=3",
         f"--window-size={w},{h}", f"--screenshot={path}", page.as_uri()],
        check=True, timeout=120,
    )
    # Edge can return before the screenshot is on disk.
    for _ in range(60):
        if Path(path).exists() and Path(path).stat().st_size > 0:
            return
        time.sleep(0.5)
    raise RuntimeError("Edge did not write the phone picture")


def main(target):
    prs = Presentation()
    prs.slide_width, prs.slide_height = px(W), px(H)
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    bg = slide.background.fill
    bg.gradient()
    bg.gradient_angle = 45
    stops = bg.gradient_stops
    stops[0].color.rgb = RGBColor.from_string("FCE8F0")
    stops[1].color.rgb = RGBColor.from_string("E9EEFC")

    shapes = slide.shapes
    for op in OPS:
        kind = op[0]
        if kind == "rect":
            _, x, y, w, h, fill, stroke, r = op
            shp = shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, px(x), px(y), px(w), px(h))
            shp.adjustments[0] = min(0.5, r / min(w, h))
            shp.shadow.inherit = False
            if fill.startswith("url("):
                hero_fill(shp)
            else:
                rgb, a = color(fill)
                shp.fill.solid()
                shp.fill.fore_color.rgb = rgb
                set_alpha(shp.fill, a)
            if stroke == "none":
                shp.line.fill.background()
            else:
                rgb, a = color(stroke)
                shp.line.color.rgb = rgb
                shp.line.width = Pt(1.5 if a < 1 else 0.75)
            shp.text_frame.text = ""
        elif kind == "circle":
            _, cx, cy, r, fill = op
            shp = shapes.add_shape(MSO_SHAPE.OVAL, px(cx - r), px(cy - r), px(2 * r), px(2 * r))
            shp.shadow.inherit = False
            shp.fill.solid()
            shp.fill.fore_color.rgb = color(fill)[0]
            shp.line.fill.background()
        elif kind == "line":
            _, x1, y1, x2, y2, col, dashed, head = op
            ln = shapes.add_connector(MSO_CONNECTOR.STRAIGHT, px(x1), px(y1), px(x2), px(y2))
            ln.line.color.rgb = color(col)[0]
            ln.line.width = Pt(2.5)
            if dashed:
                ln.line.dash_style = MSO_LINE.DASH
            if head:
                tail = etree.SubElement(ln.line._get_or_add_ln(), qn("a:tailEnd"))
                tail.set("type", "triangle")
        elif kind == "text":
            _, x, y, s, size, weight, fill, anchor, icon = op
            if icon:
                # Symbol glyphs are not in every font (Canva, PowerPoint): a dot instead.
                shp = shapes.add_shape(MSO_SHAPE.OVAL, px(x - 6), px(y - 12), px(12), px(12))
                shp.shadow.inherit = False
                shp.fill.solid()
                shp.fill.fore_color.rgb = color(fill)[0]
                shp.line.fill.background()
                continue
            width = len(s) * size * 0.62 + 24
            left = x - width / 2 if anchor == "middle" else x
            top = y - size * 1.0
            tb = shapes.add_textbox(px(left), px(top), px(width), px(size * 1.35))
            tf = tb.text_frame
            tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
            tf.word_wrap = False
            tf.vertical_anchor = MSO_ANCHOR.TOP
            p = tf.paragraphs[0]
            p.alignment = PP_ALIGN.CENTER if anchor == "middle" else PP_ALIGN.LEFT
            run = p.add_run()
            run.text = s
            run.font.name = FONT
            run.font.size = Pt(size * 0.75)
            run.font.bold = weight >= 600
            run.font.color.rgb = color(fill)[0]
        elif kind == "phone":
            png = os.path.join(tempfile.mkdtemp(prefix="phone-"), "phone.png")
            render_phone(png)
            x, y, w, h = PHONE_BOX
            pic = shapes.add_picture(png, px(x), px(y), px(w), px(h))
            pic.name = "Phone mockup (home screen)"

    prs.save(target)
    print("wrote", target)


if __name__ == "__main__":
    main(sys.argv[1])
