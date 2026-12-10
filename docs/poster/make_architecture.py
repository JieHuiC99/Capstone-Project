"""Generates docs/poster/architecture.svg (poster system architecture)."""

import sys
from html import escape

W, H = 1600, 1130
out = []
A = out.append
OPS = []  # the same drawing as editable shapes, for the PowerPoint export
PHONE = (0, 0)  # slice of `out` that draws the phone (exported as one picture)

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


def section(x, y, w, h, num, title, sub, color):
    A(f'<g data-box="1">')
    box(x, y, w, h, fill="#FFFFFFD9", stroke=color + "55", r=22, extra='stroke-width="2" filter="url(#soft)"')
    circ(x + 34, y + 38, 18, color)
    t(x + 34, y + 44, str(num), 18, 700, "#FFFFFF", "middle", cls="")
    t(x + 64, y + 37, title, 23, 800)
    t(x + 64, y + 60, sub, 14, 400, MUTED)
    A("</g>")


def item(x, y, w, h, title, desc, tech, color, icon):
    A('<g data-box="1">')
    box(x, y, w, h)
    box(x + 12, y + 12, 34, 34, fill=color + "1A", stroke="none", r=9)
    t(x + 29, y + 35, icon, 16, 700, color, "middle", cls="", icon=True)
    t(x + 56, y + 27, title, 15.5, 700)
    lines = desc if isinstance(desc, list) else [desc]
    yy = y + 46
    for line in lines:
        t(x + 56, yy, line, 12.5, 400, MUTED)
        yy += 17
    if tech:
        t(x + 56, yy + 1, tech, 12.5, 700, color)
    A("</g>")


def circ(cx, cy, r, fill):
    OPS.append(("circle", cx, cy, r, fill))
    A(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}"/>')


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
A('<linearGradient id="screen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF5F8"/>'
  '<stop offset="1" stop-color="#F6F0FB"/></linearGradient>')
A('<filter id="soft" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#7A3E6A" flood-opacity="0.10"/></filter>')
A('<filter id="phoneShadow" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="18" dy="22" stdDeviation="16" flood-color="#5B2A55" flood-opacity="0.25"/></filter>')
for c in (INDIGO, GREEN, CORAL, PINK):
    A(f'<marker id="head-{c[1:]}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="{c}"/></marker>')
A("</defs>")
A(f'<rect width="{W}" height="{H}" fill="url(#bg)"/>')

# Title
t(40, 58, "Lotl: system architecture", 34, 800)
t(40, 86, "A web app for certification learners: AI conversation with voice, FSRS revision, 3D roleplay, live rooms and camera AR.", 16, 400, MUTED)

# ---------- 1 Client ----------
section(30, 110, 470, 790, 1, "Lotl web app", "Expo + React Native Web · TypeScript · any browser", PINK)

# 3D phone
_phone_start = len(out)
A('<g transform="translate(62 214) rotate(-6) skewY(3)" filter="url(#phoneShadow)">')
A('<rect x="-8" y="-8" width="236" height="466" rx="40" fill="#F3D6E3"/>')
A('<rect x="0" y="0" width="220" height="450" rx="34" fill="#FFFFFF" stroke="#E9C6D6" stroke-width="2"/>')
A('<rect x="9" y="9" width="202" height="432" rx="27" fill="url(#screen)"/>')
A('<rect x="78" y="17" width="64" height="15" rx="7.5" fill="#1F1B2E"/>')
A('<text x="24" y="30" font-size="10" font-weight="700" fill="#1F1B2E">9:41</text>')
A('<text x="22" y="56" font-size="9.5" fill="#5B566B">おかえり · Welcome back</text>')
A('<text x="22" y="78" font-size="17" font-weight="800" fill="#1F1B2E">Ready to talk?</text>')
A('<circle cx="186" cy="66" r="13" fill="url(#hero)"/><circle cx="186" cy="62" r="4.2" fill="#FFF"/><path d="M178.5 74 Q186 65 193.5 74" fill="#FFF"/>')
A('<rect x="22" y="88" width="52" height="17" rx="8.5" fill="#FDE3EC"/><text x="48" y="100" font-size="8.5" font-weight="700" fill="#C2335F" text-anchor="middle">JLPT N4</text>')
A('<rect x="79" y="88" width="66" height="17" rx="8.5" fill="#E8EAFB"/><text x="112" y="100" font-size="8.5" font-weight="700" fill="#4F5BD5" text-anchor="middle">🔥 5-day streak</text>')
A('<rect x="20" y="114" width="180" height="86" rx="16" fill="url(#hero)"/>')
A('<text x="32" y="134" font-size="9" fill="#FFFFFFCC">Reviews due today</text>')
A('<text x="32" y="160" font-size="21" font-weight="800" fill="#FFFFFF">12 cards</text>')
A('<rect x="32" y="171" width="72" height="18" rx="9" fill="#FFFFFF"/><text x="68" y="183.5" font-size="8.5" font-weight="700" fill="#C2335F" text-anchor="middle">Start review →</text>')
# Lotl mascot
A('<g transform="translate(160 158)"><ellipse cx="-17" cy="-14" rx="9" ry="4" fill="#F9B8CC" transform="rotate(-30 -17 -14)"/>'
  '<ellipse cx="17" cy="-14" rx="9" ry="4" fill="#F9B8CC" transform="rotate(30 17 -14)"/>'
  '<circle r="19" fill="#FDD3E0"/><circle cx="-6" cy="-2" r="2.6" fill="#1F1B2E"/><circle cx="6" cy="-2" r="2.6" fill="#1F1B2E"/>'
  '<path d="M-5 6 Q0 10 5 6" stroke="#1F1B2E" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
  '<circle cx="-11" cy="4" r="3" fill="#F7A1BB"/><circle cx="11" cy="4" r="3" fill="#F7A1BB"/></g>')
tiles = [("AI chat", "#E0457B"), ("Voice", "#E36A2E"), ("Flashcards", "#4F5BD5"),
         ("3D roleplay", "#23946A"), ("Live", "#9B4FD5"), ("Camera AR", "#D5A11E")]
for i, (name, col) in enumerate(tiles):
    cx = 20 + (i % 3) * 61
    cy = 212 + (i // 3) * 66
    A(f'<rect x="{cx}" y="{cy}" width="56" height="58" rx="12" fill="#FFFFFF" stroke="#F0E4EC"/>')
    A(f'<rect x="{cx + 17}" y="{cy + 9}" width="22" height="22" rx="7" fill="{col}22"/><circle cx="{cx + 28}" cy="{cy + 20}" r="5" fill="{col}"/>')
    A(f'<text x="{cx + 28}" y="{cy + 47}" font-size="7.6" font-weight="700" fill="#1F1B2E" text-anchor="middle">{name}</text>')
A('<circle cx="110" cy="372" r="22" fill="url(#hero)"/><rect x="105" y="360" width="10" height="16" rx="5" fill="#FFF"/>'
  '<path d="M101 370 Q110 384 119 370" stroke="#FFF" stroke-width="2" fill="none"/>')
A('<text x="110" y="408" font-size="8.5" font-weight="700" fill="#C2335F" text-anchor="middle">Hold and speak to Lotl</text>')
A('<line x1="22" y1="418" x2="198" y2="418" stroke="#F0E4EC"/>')
for i, n in enumerate(["Home", "Learn", "Review", "Profile"]):
    A(f'<text x="{40 + i * 47}" y="433" font-size="8" font-weight="{700 if i == 0 else 400}" fill="{"#C2335F" if i == 0 else "#8A8499"}" text-anchor="middle">{n}</text>')
A("</g>")
PHONE = (_phone_start, len(out))
OPS.append(("phone",))

# Main features (left of section, below phone)
t(56, 680, "Main features", 16, 800)
feats = ["AI conversation partner (text and voice)", "Voice practice with pronunciation feedback",
         "FSRS flashcards (spaced repetition)", "3D roleplay: street and café",
         "Live rooms with another learner", "Camera AR: name objects around you",
         "Certification prep: mock tests and papers"]
for i, f in enumerate(feats):
    y = 708 + i * 25
    circ(62, y - 5, 4, PINK)
    t(76, y, f, 14, 500)

# In the browser chips (right side of client section)
t(410, 200, "Runs in the browser", 13, 800, PINK_D, "middle")
chips = [("Camera AR", "MediaPipe", "EfficientDet-Lite2"), ("3D world", "React Three", "Fiber (Three.js)"),
         ("Speech output", "Web Speech", "API voice"), ("Microphone", "push-to-talk,", "16 kHz WAV")]
for i, (a, b, c) in enumerate(chips):
    y = 218 + i * 92
    A('<g data-box="1">')
    box(340, y, 140, 80, r=12)
    t(352, y + 24, a, 13.5, 700)
    t(352, y + 44, b, 12, 400, MUTED)
    t(352, y + 61, c, 12, 400, MUTED)
    A("</g>")

# ---------- 2 Backend ----------
section(560, 110, 500, 790, 2, "Application backend", "Django 5.2 + Django REST Framework · Vercel function", INDIGO)
bx, bw, bh = 580, 460, 78
items = [
    ("Auth guard", ["Verifies the Supabase JWT on every request;", "each learner sees only their own data"], "PyJWT · row-level security", "✓"),
    ("FSRS scheduler", ["Updates memory state, builds the due queue,", "logs every review"], "py-fsrs", "↻"),
    ("Conversation and grammar", ["Level-aware replies with translations;", "curated grammar rules + LLM check"], "Qwen3.8 27B + gpt-oss-20b via Groq", "✎"),
    ("Voice practice", ["Decodes the recording, transcribes it,", "times every stage (latency, CER)"], "Whisper large-v3 via Groq", "♪"),
    ("Roleplay engine", ["Authored scenario steps for the 3D café", "and the street drills"], "transitions (state machine)", "⇄"),
    ("Live rooms and camera words", ["Room codes, turns and partner messages;", "object → word in the learner's language"], "REST + Supabase Realtime signals", "◎"),
    ("Certification prep and text tools", ["Mock tests and papers scored against references;", "readings and word splitting"], "Janome · jieba · pypinyin", "✔"),
]
for i, (ti, d, te, ic) in enumerate(items):
    item(bx, 184 + i * 100, bw, 92, ti, d, te, INDIGO, ic)

# ---------- 3 AI ----------
section(1120, 110, 450, 450, 3, "AI inference", "Groq cloud API (free tier), called only by the server", CORAL)
ai = [
    ("Speech recognition", "Learner speech → text", "Whisper large-v3", "♪"),
    ("Dialogue model", "Lotl's replies, with a translation of each line", "Qwen3.8 27B", "✦"),
    ("Language checks", "Grammar check and roleplay answer matching", "gpt-oss-20b", "✓"),
    ("Vision (AR Scan)", "Names objects in one camera picture", "Qwen3.8 27B (image input)", "◉"),
]
for i, (ti, d, te, ic) in enumerate(ai):
    item(1140, 186 + i * 91, 410, 80, ti, d, te, CORAL, ic)

# ---------- 4 Supabase ----------
section(1120, 585, 450, 315, 4, "Supabase", "Managed Postgres, sign-in and realtime", GREEN)
sb = [
    ("Auth", "Email and Google sign-in; issues the JWT", "Supabase Auth", "⚿"),
    ("PostgreSQL + RLS", "Profiles, words, cards, review logs, attempts", "row-level security on every table", "▤"),
    ("Realtime", "Tells live-room partners something changed", "broadcast channels", "⇆"),
]
for i, (ti, d, te, ic) in enumerate(sb):
    item(1140, 655 + i * 80, 410, 72, ti, d, te, GREEN, ic)

# ---------- Arrows ----------
arrow(502, 430, 554, 430, INDIGO)
label(530, 395, 92, ["Request", "HTTPS + JWT"])
arrow(556, 560, 504, 560, GREEN)
label(530, 600, 92, ["Reply", "text · scores"])
arrow(1062, 300, 1114, 300, INDIGO)
label(1090, 262, 84, ["Inference", "calls"])
arrow(1116, 420, 1064, 420, CORAL)
label(1090, 458, 84, ["Model", "output"])
arrow(1062, 740, 1114, 740, INDIGO)
label(1090, 700, 84, ["Read /", "write SQL"])
# sign-in + realtime from client (dashed, under the boxes)
A(f'<path d="M200 902 V932 H1345 V906" fill="none" stroke="{GREEN}" stroke-width="3" stroke-dasharray="7 6" marker-end="url(#head-{GREEN[1:]})"/>')
OPS += [("line", 200, 902, 200, 932, GREEN, True, False), ("line", 200, 932, 1345, 932, GREEN, True, False),
        ("line", 1345, 932, 1345, 906, GREEN, True, True)]
label(805, 932, 420, ["Sign-in (JWT) and live-room signals", "the app talks to Supabase directly only for these"])

# ---------- Voice round-trip ----------
A('<g data-box="1">')
box(30, 980, 1540, 120, fill="#FFFFFFD9", stroke=PINK + "44", r=20, extra='stroke-width="2"')
box(46, 996, 190, 88, fill="url(#hero)", stroke="none", r=16)
t(141, 1034, "Voice round-trip", 18, 800, "#FFFFFF", "middle", cls="")
t(141, 1058, "one spoken turn", 13, 400, "#FFFFFFDD", "middle", cls="")
A("</g>")
steps = [("Record", "Browser mic, push-to-talk"), ("Transcribe", "Whisper large-v3 (Groq)"),
         ("Reply + feedback", "Qwen3.8, level-aware"), ("Speak", "Browser voice reads it"),
         ("Review", "New words → FSRS cards")]
sw = 248
for i, (a, b) in enumerate(steps):
    x = 256 + i * (sw + 15)
    A('<g data-box="1">')
    box(x, 996, sw, 88, r=14)
    circ(x + 30, 1040, 15, PINK)
    t(x + 30, 1045.5, str(i + 1), 15, 700, "#FFFFFF", "middle", cls="")
    t(x + 56, 1034, a, 16, 700)
    t(x + 56, 1056, b, 13, 400, MUTED)
    A("</g>")

A("</svg>")
if len(sys.argv) > 1 and sys.argv[1].endswith(".svg"):
    open(sys.argv[1], "w", encoding="utf-8", newline="").write("\n".join(out))
