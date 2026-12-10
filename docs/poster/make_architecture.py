"""Generates docs/poster/architecture.svg (poster system architecture, wide layout).

Usage: python make_architecture.py architecture.svg
make_architecture_pptx.py reuses OPS (the same drawing as editable shapes) for PowerPoint.
"""

import base64
import sys
from html import escape
from pathlib import Path

W, H = 2248, 830
out = []
A = out.append
OPS = []  # the same drawing as editable shapes, for the PowerPoint export
PHONE = (0, 0)  # slice of `out` that draws the phone (exported as one picture)
PHONE_BOX = (14, 70, 330, 570)  # x, y, w, h of the phone picture (with its shadow)

PINK, PINK_D = "#E0457B", "#C2335F"
INDIGO = "#4F5BD5"
CORAL = "#E36A2E"
GREEN = "#23946A"
INK, MUTED = "#1F1B2E", "#5B566B"
FONT = "Inter, 'Segoe UI', Arial, sans-serif"


def t(x, y, s, size=14, weight=400, fill=INK, anchor="start", cls="fit", icon=False):
    OPS.append(("text", x, y, s, size, weight, fill, anchor, icon))
    A(
        f'<text class="{cls}" x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" '
        f'fill="{fill}" text-anchor="{anchor}">{escape(s)}</text>'
    )


def box(x, y, w, h, fill="#FFFFFF", stroke="#ECE6F2", r=14, extra=""):
    OPS.append(("rect", x, y, w, h, fill, stroke, r))
    A(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" {extra}/>')


def circ(cx, cy, r, fill):
    OPS.append(("circle", cx, cy, r, fill))
    A(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}"/>')


def section(x, y, w, h, num, title, sub, color):
    A('<g data-box="1">')
    box(x, y, w, h, fill="#FFFFFFD9", stroke=color + "55", r=22, extra='stroke-width="2" filter="url(#soft)"')
    circ(x + 34, y + 38, 18, color)
    t(x + 34, y + 44, str(num), 18, 700, "#FFFFFF", "middle", cls="")
    t(x + 64, y + 37, title, 23, 800)
    t(x + 64, y + 60, sub, 14, 400, MUTED)
    A("</g>")


def icon_square(x, y, color, icon):
    box(x, y, 34, 34, fill=color + "1A", stroke="none", r=9)
    t(x + 17, y + 23, icon, 16, 700, color, "middle", cls="", icon=True)


def item(x, y, w, h, title, desc, tech, color, icon):
    """A card: title, one or two lines of description, then the technology in colour."""
    lines = desc if isinstance(desc, list) else [desc]
    content = 27 + 17 * len(lines) + 18
    dy = max(0, (h - content - 6) // 2)
    A('<g data-box="1">')
    box(x, y, w, h)
    icon_square(x + 12, y + dy + 12, color, icon)
    t(x + 56, y + dy + 27, title, 15.5, 700)
    yy = y + dy + 46
    for line in lines:
        t(x + 56, yy, line, 12.5, 400, MUTED)
        yy += 17
    t(x + 56, yy + 1, tech, 12.5, 700, color)
    A("</g>")


def compact(x, y, w, h, title, desc, tech, color, icon):
    """A one-row card: title with the technology on the right, description below."""
    A('<g data-box="1">')
    box(x, y, w, h)
    icon_square(x + 10, y + (h - 34) / 2, color, icon)
    t(x + 54, y + 23, title, 15, 700)
    t(x + w - 14, y + 23, tech, 12.5, 700, color, "end")
    t(x + 54, y + 41, desc, 12.5, 400, MUTED)
    A("</g>")


def arrow(x1, y1, x2, y2, color, dashed=False):
    OPS.append(("line", x1, y1, x2, y2, color, dashed, True))
    dash = ' stroke-dasharray="7 6"' if dashed else ""
    A(
        f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="3.5"'
        f' stroke-linecap="round" marker-end="url(#head-{color[1:]})"{dash}/>'
    )


def label(cx, cy, w, lines):
    A('<g data-box="1">')
    h = 12 + 17 * len(lines)
    box(cx - w / 2, cy - h / 2, w, h, r=9)
    yy = cy - h / 2 + 20
    for i, line in enumerate(lines):
        t(cx, yy, line, 12.5 if i else 13, 700 if i == 0 else 400, INK if i == 0 else MUTED, "middle")
        yy += 17
    A("</g>")


A(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="{FONT}">')
A("<defs>")
A('<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FCE8F0"/>'
  '<stop offset="0.55" stop-color="#F4EEFB"/><stop offset="1" stop-color="#E9EEFC"/></linearGradient>')
A('<linearGradient id="hero" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F07AA0"/>'
  '<stop offset="1" stop-color="#E0457B"/></linearGradient>')
A('<filter id="soft" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#7A3E6A" flood-opacity="0.10"/></filter>')
A('<filter id="phoneShadow" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="18" dy="22" stdDeviation="16" flood-color="#5B2A55" flood-opacity="0.25"/></filter>')
for c in (INDIGO, GREEN, CORAL, PINK):
    A(f'<marker id="head-{c[1:]}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="{c}"/></marker>')
A("</defs>")
A(f'<rect width="{W}" height="{H}" fill="url(#bg)"/>')

TOP, BOT = 24, 624  # the three columns share this height

# ---------- 1 Web app ----------
section(24, TOP, 800, BOT - TOP, 1, "Web app", "Expo + React Native Web · TypeScript · any browser", PINK)

# 3D phone with the real home screen (a screenshot of the web app; the learner's name removed)
_phone_start = len(out)
A('<g transform="translate(52 128) rotate(-6) skewY(3)" filter="url(#phoneShadow)">')
A('<rect x="-8" y="-8" width="236" height="466" rx="40" fill="#F3D6E3"/>')
A('<rect x="0" y="0" width="220" height="450" rx="34" fill="#FFFFFF" stroke="#E9C6D6" stroke-width="2"/>')
_shot = base64.b64encode((Path(__file__).resolve().parent / "home-screen.jpg").read_bytes()).decode()
A('<clipPath id="screenClip"><rect x="9" y="9" width="202" height="432" rx="27"/></clipPath>')
A(f'<image href="data:image/jpeg;base64,{_shot}" x="9" y="9" width="202" height="432" '
  'preserveAspectRatio="xMidYMin slice" clip-path="url(#screenClip)"/>')
A("</g>")
PHONE = (_phone_start, len(out))
OPS.append(("phone",))

# In the browser
t(410, 110, "Runs in the browser", 13, 800, PINK_D, "middle")
chips = [("Camera AR", "MediaPipe", "EfficientDet-Lite2"), ("3D world", "React Three", "Fiber (Three.js)"),
         ("Speech output", "Web Speech", "API voice"), ("Microphone", "push-to-talk,", "16 kHz WAV")]
for i, (a, b, c) in enumerate(chips):
    y = 124 + i * 120
    A('<g data-box="1">')
    box(340, y, 140, 104, r=12)
    t(352, y + 34, a, 13.5, 700)
    t(352, y + 56, b, 12, 400, MUTED)
    t(352, y + 74, c, 12, 400, MUTED)
    A("</g>")

# Main features and languages
A('<g data-box="1">')
box(500, 96, 304, 374, r=14)
t(518, 126, "Main features", 16, 800)
feats = ["AI conversation partner (text, voice)", "Voice practice with feedback",
         "FSRS flashcards (spaced repetition)", "3D roleplay: street and café",
         "Live rooms with another learner", "Camera AR: name objects around you",
         "Certification prep: mock tests"]
for i, f in enumerate(feats):
    y = 162 + i * 42
    circ(526, y - 5, 4, PINK)
    t(540, y, f, 13.5, 500)
A("</g>")
A('<g data-box="1">')
box(500, 484, 304, 124, r=14)
t(518, 514, "Languages and exams", 16, 800)
t(518, 542, "Japanese · Chinese · Korean · English", 13.5, 500)
t(518, 566, "JLPT · HSK · TOPIK · CEFR", 13.5, 500)
t(518, 590, "Demo: JLPT N5–N4", 12.5, 400, MUTED)
A("</g>")

# ---------- 2 Backend ----------
BX = 924
section(BX, TOP, 760, BOT - TOP, 2, "Application backend", "Django 5.2 + Django REST Framework · Vercel function", INDIGO)
item(BX + 20, 100, 720, 92, "Auth guard",
     ["Verifies the Supabase JWT on every request. Each learner sees only their own data."],
     "PyJWT · row-level security", INDIGO, "✓")
cards = [
    ("FSRS scheduler", ["Updates memory state, builds the due queue,", "logs every review"], "py-fsrs", "↻"),
    ("Conversation and grammar", ["Level-aware replies with translations;", "curated grammar rules + LLM check"],
     "Qwen3.8 27B + gpt-oss-20b via Groq", "✎"),
    ("Voice practice", ["Decodes the recording, transcribes it,", "times every stage (latency, CER)"],
     "Whisper large-v3 via Groq", "♪"),
    ("Roleplay engine", ["Authored scenario steps for the 3D café", "and the street drills"],
     "transitions (state machine)", "⇄"),
    ("Live rooms and camera words", ["Room codes, turns, partner messages;", "camera labels → words, Scan photo to AI"],
     "REST + Supabase Realtime signals", "◎"),
    ("Certification prep", ["Scores mock tests against references;", "splits words and adds readings"],
     "kana similarity · Janome · jieba · pypinyin", "✔"),
]
for i, (ti, d, te, ic) in enumerate(cards):
    item(BX + 20 + (i % 2) * 365, 206 + (i // 2) * 136, 355, 124, ti, d, te, INDIGO, ic)

# ---------- 3 AI and 4 Supabase ----------
CX = 1784
section(CX, TOP, 440, 320, 3, "AI inference", "Groq cloud API (free tier), called only by the server", CORAL)
ai = [
    ("Speech recognition", "Learner speech → text", "Whisper large-v3", "♪"),
    ("Dialogue model", "Lotl's replies, with a translation of each line", "Qwen3.8 27B", "✦"),
    ("Language checks", "Grammar check and roleplay answer matching", "gpt-oss-20b", "✓"),
    ("Vision (AR Scan)", "Names objects in one Scan photo (not kept)", "Qwen3.8 27B", "◉"),
]
for i, (ti, d, te, ic) in enumerate(ai):
    compact(CX + 16, 94 + i * 62, 408, 54, ti, d, te, CORAL, ic)

section(CX, 362, 440, BOT - 362, 4, "Supabase", "Managed Postgres, sign-in and realtime", GREEN)
sb = [
    ("Auth", "Email and Google sign-in; issues the JWT", "Supabase Auth", "⚿"),
    ("PostgreSQL + RLS", "Profiles, words, cards, review logs, attempts", "row-level security", "▤"),
    ("Realtime", "Tells live-room partners something changed", "broadcast", "⇆"),
]
for i, (ti, d, te, ic) in enumerate(sb):
    compact(CX + 16, 432 + i * 62, 408, 54, ti, d, te, GREEN, ic)

# ---------- Arrows ----------
arrow(826, 300, 918, 300, INDIGO)
label(872, 262, 96, ["Request", "HTTPS + JWT"])
arrow(920, 440, 828, 440, GREEN)
label(872, 478, 96, ["Reply", "text · scores"])
arrow(1686, 150, 1778, 150, INDIGO)
label(1734, 112, 90, ["Inference", "calls"])
arrow(1780, 270, 1688, 270, CORAL)
label(1734, 308, 90, ["Model", "output"])
arrow(1686, 500, 1778, 500, INDIGO)
label(1734, 462, 90, ["Read / write", "Django ORM"])
# sign-in and live-room signals go from the browser straight to Supabase
A(f'<path d="M180 626 V656 H2004 V630" fill="none" stroke="{GREEN}" stroke-width="3" stroke-dasharray="7 6" marker-end="url(#head-{GREEN[1:]})"/>')
OPS += [("line", 180, 626, 180, 656, GREEN, True, False), ("line", 180, 656, 2004, 656, GREEN, True, False),
        ("line", 2004, 656, 2004, 630, GREEN, True, True)]
label(1124, 656, 420, ["Sign-in (JWT) and live-room signals", "the app talks to Supabase directly only for these"])

# ---------- Voice round-trip ----------
VY = 700
A('<g data-box="1">')
box(24, VY, W - 48, 112, fill="#FFFFFFD9", stroke=PINK + "44", r=20, extra='stroke-width="2"')
box(40, VY + 14, 220, 84, fill="url(#hero)", stroke="none", r=16)
t(150, VY + 50, "Voice round-trip", 18, 800, "#FFFFFF", "middle", cls="")
t(150, VY + 74, "one spoken turn", 13, 400, "#FFFFFFDD", "middle", cls="")
A("</g>")
steps = [("Record", "Browser mic, push-to-talk"), ("Transcribe", "Whisper large-v3 (Groq)"),
         ("Reply + feedback", "Qwen3.8 27B, level-aware"), ("Speak", "Web Speech API reads it"),
         ("Review", "New words → FSRS cards")]
sw = 370
for i, (a, b) in enumerate(steps):
    x = 280 + i * (sw + 16)
    A('<g data-box="1">')
    box(x, VY + 14, sw, 84, r=14)
    circ(x + 32, VY + 56, 15, PINK)
    t(x + 32, VY + 61.5, str(i + 1), 15, 700, "#FFFFFF", "middle", cls="")
    t(x + 60, VY + 50, a, 16, 700)
    t(x + 60, VY + 72, b, 13, 400, MUTED)
    A("</g>")

A("</svg>")
if len(sys.argv) > 1 and sys.argv[1].endswith(".svg"):
    open(sys.argv[1], "w", encoding="utf-8", newline="").write("\n".join(out))
