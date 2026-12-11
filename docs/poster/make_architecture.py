"""Generates docs/poster/architecture.svg (poster system architecture, icon figure).

Usage: python make_architecture.py architecture.svg
make_architecture_pptx.py reuses OPS (the same drawing as editable shapes) for PowerPoint.
"""

import base64
import sys
from html import escape
from pathlib import Path

W, H = 2000, 770
out = []
A = out.append
OPS = []  # the same drawing as editable shapes, for the PowerPoint export
PHONE = (0, 0)  # slice of `out` that draws the phone (exported as one picture)
PHONE_BOX = (14, 150, 330, 570)  # x, y, w, h of the phone picture (with its shadow)

PINK, PINK_D = "#E0457B", "#C2335F"
INDIGO = "#4F5BD5"
PURPLE = "#7B4FD6"
GREEN = "#23946A"
INK, MUTED = "#1F1B2E", "#5B566B"
FONT = "Inter, 'Segoe UI', 'Noto Sans JP', 'Yu Gothic', Meiryo, sans-serif"

# 24x24 line icons (stroke only), drawn for this poster.
ICONS = {
    "globe": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z",
    "server": "M4 4h16v6H4z M4 14h16v6H4z M8 7h.01 M8 17h.01",
    "spark": "M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z",
    "shield": "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z M9 12l2 2 4-4",
    "chat": "M4 5h16v11H9l-5 4z M8 9h8 M8 12h5",
    "cards": "M4 8h12v12H4z M8 4h12v12",
    "users": "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6 M16 5.2a3 3 0 0 1 0 5.6 M18 14.5c1.8.9 3 2.8 3 5.5",
    "camera": "M3 8h4l2-3h6l2 3h4v11H3z M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "test": "M8 3h8v3H8z M6 4.5H5V21h14V4.5h-1 M9 14l2 2 4-4",
    "mic": "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z M5 11a7 7 0 0 0 14 0 M12 18v3",
    "translate": "M4 5h9 M8.5 3v2 M6 5c1 3.5 3.5 6 7 7 M11 5c-1 3.5-3.5 6-7 7 M13 21l4-9 4 9 M14.5 18h5",
    "grammar": "M3 18l5-13 5 13 M5 13h6 M14 16l3 3 5-6",
    "scan": "M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "key": "M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 12h9 M18 12v3 M21 12v2",
    "db": "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6 M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
    "signal": "M12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M8.5 8.5a5 5 0 0 0 0 7 M15.5 8.5a5 5 0 0 1 0 7 M5.5 5.5a9 9 0 0 0 0 13 M18.5 5.5a9 9 0 0 1 0 13",
    "send": "M21 3L3 10l7 3 3 7z M10 13L21 3",
    "reply": "M9 7l-5 5 5 5 M4 12h11a5 5 0 0 1 5 5v1",
    "cpu": "M7 7h10v10H7z M10 10h4v4h-4z M9 3v4 M15 3v4 M9 17v4 M15 17v4 M3 9h4 M3 15h4 M17 9h4 M17 15h4",
    "speaker": "M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6 M19 6a8 8 0 0 1 0 12",
    "eye": "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "check": "M5 12l4 4 10-10",
}


def t(x, y, s, size=14, weight=400, fill=INK, anchor="start", cls="fit"):
    OPS.append(("text", x, y, s, size, weight, fill, anchor))
    A(
        f'<text class="{cls}" x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" '
        f'fill="{fill}" text-anchor="{anchor}">{escape(s)}</text>'
    )


def box(x, y, w, h, fill="#FFFFFF", stroke="#ECE6F2", r=14, extra=""):
    OPS.append(("rect", x, y, w, h, fill, stroke, r))
    A(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" {extra}/>')


def circ(cx, cy, r, fill, stroke="none"):
    OPS.append(("circle", cx, cy, r, fill, stroke))
    A(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')


def icon(name, x, y, size, color):
    """A line icon with its top-left corner at x, y."""
    OPS.append(("icon", name, x, y, size, color))
    s = size / 24
    A(
        f'<path transform="translate({x} {y}) scale({s})" d="{ICONS[name]}" fill="none" stroke="{color}" '
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
    )


def badge(cx, cy, name, color, label=None):
    """Round icon badge on an arrow, with a short label under it."""
    circ(cx, cy, 20, "#FFFFFF", color)
    icon(name, cx - 11, cy - 11, 22, color)
    if label:
        t(cx, cy + 42, label, 15, 700, color, "middle", cls="")


def tile(x, y, name, color, size=40):
    box(x, y, size, size, fill=color + "1A", stroke="none", r=10)
    icon(name, x + (size - 22) / 2, y + (size - 22) / 2, 22, color)


def panel(x, y, w, h, num, title, sub, color, head_icon):
    A('<g data-box="1">')
    box(x, y, w, h, fill="#FFFFFFE6", stroke=color + "66", r=22, extra='stroke-width="2" filter="url(#soft)"')
    box(x + 12, y + 12, w - 24, 64, fill=color + "14", stroke="none", r=14)
    circ(x + 42, y + 44, 17, color)
    t(x + 42, y + 50, str(num), 17, 700, "#FFFFFF", "middle", cls="")
    t(x + 70, y + 40, title, 23, 800)
    t(x + 70, y + 63, sub, 14, 500, MUTED)
    icon(head_icon, x + w - 50, y + 31, 26, color)
    A("</g>")


def row2(x, y, w, h, name, title, tech, color):
    """Row with an icon tile, a title and the technology under it."""
    A('<g data-box="1">')
    box(x, y, w, h)
    tile(x + 12, y + (h - 40) / 2, name, color)
    t(x + 66, y + h / 2 - 3, title, 17, 700)
    t(x + 66, y + h / 2 + 17, tech, 13.5, 600, color)
    A("</g>")


def row1(x, y, w, h, name, title, tech, color):
    """One-line row: icon tile, title, technology on the right."""
    A('<g data-box="1">')
    box(x, y, w, h)
    tile(x + 10, y + (h - 36) / 2, name, color, 36)
    t(x + 58, y + h / 2 + 6, title, 16.5, 700)
    t(x + w - 14, y + h / 2 + 5, tech, 13.5, 600, color, "end")
    A("</g>")


def arrow(x1, y1, x2, y2, color, both=False):
    OPS.append(("line", x1, y1, x2, y2, color, False, "both" if both else True))
    start = f' marker-start="url(#head-{color[1:]})"' if both else ""
    A(
        f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="3.5"'
        f' stroke-linecap="round" marker-end="url(#head-{color[1:]})"{start}/>'
    )


def dashed(points, color):
    d = "M" + " L".join(f"{x} {y}" for x, y in points)
    A(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="3" stroke-dasharray="8 7" '
      f'marker-end="url(#head-{color[1:]})"/>')
    for i, (a, b) in enumerate(zip(points, points[1:])):
        OPS.append(("line", *a, *b, color, True, i == len(points) - 2))


A(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="{FONT}">')
A("<defs>")
A('<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FCE8F0"/>'
  '<stop offset="0.55" stop-color="#F4EEFB"/><stop offset="1" stop-color="#E9EEFC"/></linearGradient>')
A('<filter id="soft" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#7A3E6A" flood-opacity="0.10"/></filter>')
A('<filter id="phoneShadow" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="18" dy="22" stdDeviation="16" flood-color="#5B2A55" flood-opacity="0.25"/></filter>')
for c in (INDIGO, GREEN, PURPLE, PINK):
    A(f'<marker id="head-{c[1:]}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="{c}"/></marker>')
A("</defs>")
A(f'<rect width="{W}" height="{H}" fill="url(#bg)"/>')

TOP, BOT = 90, 656

# ---------- 1 Web app: the phone only ----------
A('<g data-box="1">')
box(20, TOP, 310, 70, fill="#FFFFFFE6", stroke=PINK + "66", r=18, extra='stroke-width="2" filter="url(#soft)"')
circ(52, TOP + 35, 17, PINK)
t(52, TOP + 41, "1", 17, 700, "#FFFFFF", "middle", cls="")
t(80, TOP + 31, "Lotl web app", 22, 800)
t(80, TOP + 53, "Expo + React Native Web", 14, 500, MUTED)
A("</g>")
icon("globe", 288, TOP + 22, 26, PINK)

_phone_start = len(out)
A('<g transform="translate(62 196) rotate(-6) skewY(3)" filter="url(#phoneShadow)">')
A('<rect x="-8" y="-8" width="236" height="466" rx="40" fill="#F3D6E3"/>')
A('<rect x="0" y="0" width="220" height="450" rx="34" fill="#FFFFFF" stroke="#E9C6D6" stroke-width="2"/>')
_shot = base64.b64encode((Path(__file__).resolve().parent / "home-screen.jpg").read_bytes()).decode()
A('<clipPath id="screenClip"><rect x="9" y="9" width="202" height="432" rx="27"/></clipPath>')
A(f'<image href="data:image/jpeg;base64,{_shot}" x="9" y="9" width="202" height="432" '
  'preserveAspectRatio="xMidYMin slice" clip-path="url(#screenClip)"/>')
A("</g>")
PHONE = (_phone_start, len(out))
OPS.append(("phone",))

# ---------- 2 Backend ----------
BX, BW = 480, 420
panel(BX, TOP, BW, BOT - TOP, 2, "Application backend", "Django 5.2 + DRF · Vercel", INDIGO, "server")
backend = [
    ("shield", "JWT verification", "PyJWT · own data only"),
    ("chat", "Chat & voice", "level-aware replies · grammar rules"),
    ("cards", "FSRS flashcards", "py-fsrs scheduler"),
    ("users", "Roleplay & live rooms", "transitions state machine"),
    ("camera", "Camera vocabulary", "detected objects → course words"),
    ("test", "Certification prep", "mock tests · Janome · jieba"),
]
for i, (ic, ti, te) in enumerate(backend):
    row2(BX + 16, 184 + i * 78, BW - 32, 66, ic, ti, te, INDIGO)

# ---------- 3 AI and 4 Supabase ----------
CX, CW = 1050, 400
panel(CX, TOP, CW, 300, 3, "AI inference", "Groq API · free tier", PURPLE, "spark")
ai = [
    ("mic", "Speech-to-text", "Whisper large-v3"),
    ("translate", "Reply & translation", "Qwen3.8 27B"),
    ("grammar", "Grammar check", "gpt-oss-20b"),
    ("scan", "Image recognition", "Qwen3.8 27B vision"),
]
for i, (ic, ti, te) in enumerate(ai):
    row1(CX + 16, 182 + i * 50, CW - 32, 44, ic, ti, te, PURPLE)

panel(CX, 410, CW, BOT - 410, 4, "Supabase", "Postgres · Auth · Realtime", GREEN, "db")
sb = [
    ("key", "Auth & JWT", "email + Google"),
    ("db", "PostgreSQL + RLS", "row-level security"),
    ("signal", "Realtime", "live-room broadcast"),
]
for i, (ic, ti, te) in enumerate(sb):
    row1(CX + 16, 502 + i * 50, CW - 32, 44, ic, ti, te, GREEN)

# ---------- Example result ----------
EX, EW = 1490, 490
panel(EX, TOP, EW, BOT - TOP, 5, "Example chat", "What the learner sees", PINK, "chat")
icon("mic", 1818, 186, 16, PINK_D)
t(1956, 199, "Learner (spoken)", 14, 700, PINK_D, "end", cls="")
A('<g data-box="1">')
box(1650, 210, 306, 84, fill=PINK_D, stroke="none", r=18)
t(1670, 246, "駅はどこですか？", 24, 700, "#FFFFFF")
icon("translate", 1670, 262, 16, "#FFFFFF")
t(1694, 276, "Where is the station?", 15, 500, "#FFFFFF")
A("</g>")
A('<g data-box="1">')
box(1768, 304, 188, 32, fill=GREEN + "1A", stroke="none", r=16)
icon("check", 1780, 311, 18, GREEN)
t(1804, 325, "Grammar correct", 14, 700, GREEN)
A("</g>")

icon("speaker", 1514, 362, 16, PINK_D)
t(1538, 375, "Lotl replies", 14, 700, PINK_D, cls="")
A('<g data-box="1">')
box(1514, 386, 306, 84, fill="#FFFFFF", stroke="#E3D9EA", r=18)
t(1534, 422, "駅はこの道の先です。", 24, 700)
icon("translate", 1534, 438, 16, MUTED)
t(1558, 452, "It's down this road.", 15, 500, MUTED)
A("</g>")
A('<g data-box="1">')
box(1514, 480, 214, 32, fill=PINK + "14", stroke="none", r=16)
icon("speaker", 1526, 487, 18, PINK_D)
t(1550, 501, "Read aloud to learner", 14, 700, PINK_D)
A("</g>")

A('<g data-box="1">')
box(1506, 536, 458, 104, fill=INDIGO + "12", stroke=INDIGO + "44", r=16)
tile(1522, 552, "cards", INDIGO)
t(1576, 566, "New word → flashcard", 16, 700)
t(1576, 598, "駅 えき · station", 20, 700, INDIGO)
t(1576, 624, "FSRS picks the next review day", 13.5, 500, MUTED)
A("</g>")

# ---------- Arrows with icon badges ----------
arrow(342, 330, 468, 330, INDIGO)
badge(405, 330, "send", INDIGO, "HTTPS + JWT")
arrow(468, 470, 342, 470, PINK)
badge(405, 470, "reply", PINK, "Text & scores")

arrow(912, 230, 1038, 230, PURPLE)
badge(975, 230, "cpu", PURPLE, "AI request")
arrow(1038, 330, 912, 330, PURPLE)
badge(975, 330, "reply", PURPLE, "AI result")

arrow(914, 554, 1036, 554, GREEN, both=True)
badge(975, 554, "db", GREEN, "Read / write")

# the result the learner sees
dashed([(175, TOP), (175, 42), (1735, 42), (1735, TOP - 4)], PINK)
A('<g data-box="1">')
box(870, 24, 186, 36, fill="#FFFFFF", stroke=PINK + "66", r=18)
icon("eye", 884, 31, 22, PINK_D)
t(914, 48, "Shown in the app", 15, 700, PINK_D)
A("</g>")

# sign-in and live-room signals go from the browser straight to Supabase
dashed([(175, 690), (175, 728), (1250, 728), (1250, BOT + 6)], GREEN)
A('<g data-box="1">')
box(560, 708, 272, 40, fill="#FFFFFF", stroke=GREEN + "66", r=20)
icon("key", 576, 717, 22, GREEN)
icon("signal", 602, 717, 22, GREEN)
t(634, 734, "Sign-in & live-room signals", 15, 700, GREEN)
A("</g>")

A("</svg>")
if len(sys.argv) > 1 and sys.argv[1].endswith(".svg"):
    open(sys.argv[1], "w", encoding="utf-8", newline="").write("\n".join(out))
