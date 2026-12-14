"""Render the demo video from still frames plus synthetic narration (drafts d4, d5, d6...; a draft N is shots_dN.json + lines_dN.txt).
Rebuild from scratch, from anywhere (Windows, Git Bash; ffmpeg on PATH; venv needs Pillow, numpy, soundfile):
  d4 (Kokoro, ~1:42):  C:/ttsv/kokoro/Scripts/python.exe -I docs/submission/video/render.py [--keep-audio]
       reads shots_d4.json + the top table of ../VIDEO_SCRIPT.md; writes out/earned_autonomy_d4.mp4, contact_d4.jpg
  d5 (ElevenLabs):     ... render.py --script d5 --voice-dir <dir with sNN.wav + timings.json>
       reads shots_d5.json + lines_d5.txt; writes out/earned_autonomy_d5.mp4, out/contact_d5.jpg (work files in out/d5/)
  d5 cards only (no audio needed):  ... render.py --script d5 --cards-only  -> out/d5_cards/*.png + contact_cards.jpg
Cards are data in shots_dN.json ("card": {"kind": headline|cast|rule|bullets, ...}; see build_cards), so a new card is a JSON entry.
Shot length: d4 = max(voice + 0.5 s, the script's Time slot); d5 = voice + 0.6 s (cards + 0.9 s). Output is git-ignored.
"""
import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"     # reassigned in main(): out/ for d4, out/d5 for d5
FPS = 30
S = 2                      # composite scale: 3840x2160, downscaled by zoompan to 1920x1080
W, H = 1920, 1080
BG = (0xF4, 0xF5, 0xF7)
TEAL = (0x0B, 0x4F, 0x4A)
TEAL2 = (0x12, 0x63, 0x5D)
MINT = (0xCF, 0xE9, 0xE5)
AMBER = (0xF2, 0xA9, 0x3B)
GREY = (176, 190, 188)
FONT = "C:/Windows/Fonts/segoeui.ttf"
FONT_B = "C:/Windows/Fonts/segoeuib.ttf"
PYTHON = sys.executable


def run(cmd):
    print(">", " ".join(str(c) for c in cmd)[:200])
    subprocess.run([str(c) for c in cmd], check=True)


def font(path, px):
    return ImageFont.truetype(path, px * S)


def parse_voice(script_md: Path):
    """Voice column of the first table (draft 4), keyed by Time. Quotes stripped."""
    voice, in_table, times = {}, False, []
    for line in script_md.read_text(encoding="utf-8").splitlines():
        if line.startswith("| Time |"):
            in_table = True
            continue
        if not in_table or line.startswith("|---"):
            continue
        if not line.startswith("|"):
            break
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        t, v = cells[0], cells[-1]
        times.append(t)
        m = re.fullmatch(r'"(.*)"', v)
        if m:
            voice[t] = m.group(1)
    return voice, times


def secs(t):
    m, s = t.split(":")
    return int(m) * 60 + int(s)


def shadowed(canvas, img, cx, cy):
    """Paste img (RGB) centred at cx,cy with soft shadow and 12 px (x S) rounded corners."""
    x, y = cx - img.width // 2, cy - img.height // 2
    r = 12 * S
    pad = 80 * S
    sh = Image.new("RGBA", (img.width + 2 * pad, img.height + 2 * pad), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([pad, pad, pad + img.width, pad + img.height], r, fill=(0, 0, 0, 80))
    sh = sh.filter(ImageFilter.GaussianBlur(18 * S))
    canvas.alpha_composite(sh, (x - pad, y + 10 * S - pad))
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, img.width - 1, img.height - 1], r, fill=255)
    canvas.paste(img.convert("RGBA"), (x, y), mask)


def tag_overlay(canvas, text):
    d = ImageDraw.Draw(canvas)
    f = font(FONT, 20)
    w = d.textlength(text, font=f)
    d.text((W * S - 52 * S - w, H * S - 54 * S), text, font=f, fill=(125, 132, 142, 255))


def bar(canvas, text, x0, y0, size=26, h=62, pad=28, centre=False):
    """Dark translucent bar with white Segoe UI text; (x0, y0) top-left, or top-centre if centre."""
    f = font(FONT, size)
    tw = ImageDraw.Draw(canvas).textlength(text, font=f)
    w = tw + 2 * pad * S
    if centre:
        x0 = x0 - w / 2
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).rounded_rectangle([x0, y0, x0 + w, y0 + h * S], 8 * S, fill=(18, 24, 33, 205))
    canvas.alpha_composite(layer)
    ImageDraw.Draw(canvas).text((x0 + pad * S, y0 + h * S // 2), text, font=f, fill=(255, 255, 255, 255), anchor="lm")


def lower_third(canvas, text):
    bar(canvas, text, 60 * S, 915 * S, size=30, h=70)


def make_shot_image(frames, img, lower, tag, dest, crop_dest):
    crop = Image.open(frames / img["file"]).convert("RGB").crop(tuple(img["crop"]))
    crop.save(crop_dest)
    w, h = crop.size
    f = min(1760 / w, img.get("maxh", 900) / h, 3.0) * S   # "maxh" (optional): cap the scaled height so a caption fits
    big = crop.resize((round(w * f), round(h * f)), Image.LANCZOS)
    big = big.filter(ImageFilter.UnsharpMask(radius=1 * S, percent=60, threshold=0))  # light, keeps 3x text crisp
    dy = 36 * S if img.get("chip") else 0   # room for the chip above the crop
    cy = H * S // 2 + dy // 2
    canvas = Image.new("RGBA", (W * S, H * S), BG + (255,))
    shadowed(canvas, big, W * S // 2, cy)
    if img.get("chip"):     # label chip: top-left, just above the crop (never over its text)
        bar(canvas, img["chip"], W * S // 2 - big.width // 2, cy - big.height // 2 - 16 * S - 56 * S, size=34, h=56, pad=22)
    caps = img.get("caption") or []
    for k, cap in enumerate([caps] if isinstance(caps, str) else caps):   # caption bars centred under the crop, stacked
        bar(canvas, cap, W * S // 2, cy + big.height // 2 + (20 + 68 * k) * S, size=30, h=56, pad=22, centre=True)
    if lower:
        lower_third(canvas, lower)
    tag_overlay(canvas, tag)
    canvas.convert("RGB").save(dest)


def make_end_card(cfg, dest):
    canvas = Image.new("RGB", (W * S, H * S), cfg["background"])
    d = ImageDraw.Draw(canvas)
    cx = W * S // 2
    d.text((cx, 330 * S), cfg["title"], font=font(FONT_B, 92), fill="white", anchor="mm")
    d.text((cx, 440 * S), cfg["tagline"], font=font(FONT, 36), fill="white", anchor="mm")
    y = 640 * S
    for line in cfg["disclosures"]:
        d.text((cx, y), line, font=font(FONT, 22), fill=(176, 190, 188), anchor="mm")
        y += 36 * S
    canvas.save(dest)


# ---------------------------------------------------------------- explainer cards (d5): own flat graphics, no Atlassian marks
def wrap(d, text, f, maxw):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= maxw * S or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    return lines + [cur]


def wrap_bal(d, text, f, maxw):
    """Wrap, then narrow the width as far as the line count allows (no one-word last lines)."""
    n = len(wrap(d, text, f, maxw))
    lo, hi = maxw // 3, maxw
    while hi - lo > 4:
        mid = (lo + hi) // 2
        lo, hi = (lo, mid) if len(wrap(d, text, f, mid)) == n else (mid, hi)
    return wrap(d, text, f, hi)


def text_block(d, text, f, cx, top, maxw, fill, lead=1.25, anchor="ma"):
    """Centred wrapped text; returns the y below the block (all numbers in 1080p px)."""
    y = top * S
    for ln in wrap_bal(d, text, f, maxw):
        d.text((cx * S, y), ln, font=f, fill=fill, anchor=anchor)
        y += int(f.size * lead)
    return y // S


def new_card():
    im = Image.new("RGB", (W * S, H * S), TEAL)
    return im, ImageDraw.Draw(im)


def card_headline(title, sub, tsize=96, ssize=52):
    im, d = new_card()
    ft, fs = font(FONT_B, tsize), font(FONT, ssize)
    nt, ns = len(wrap_bal(d, title, ft, 1560)), len(wrap_bal(d, sub, fs, 1400))
    total = nt * tsize * 1.2 + 50 + ns * ssize * 1.3
    top = (H - total) / 2
    y = text_block(d, title, ft, W // 2, top, 1560, "white", 1.2)
    text_block(d, sub, fs, W // 2, y + 50, 1400, MINT, 1.3)
    return [im]


def circle_avatar(im, cx, cy, r, kind, tile_fill):
    d = ImageDraw.Draw(im)
    box = [(cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S]
    if kind == "kestrel":
        d.ellipse(box, fill=(0xF4, 0xF5, 0xF7))
        bird = Image.open(HERE.parent.parent.parent / "static/agents-ui/src/assets/birds/kestrel-384.webp").convert("RGBA")
        k = int(2 * r * 0.9 * S)
        bird = bird.resize((k, k), Image.LANCZOS)
        im.paste(bird, (int(cx * S - k / 2), int(cy * S - k / 2)), bird)
    else:  # simple neutral initial circle, no face
        d.ellipse(box, fill=MINT)
        d.text((cx * S, cy * S), kind, font=font(FONT_B, int(r * 1.15)), fill=TEAL, anchor="mm")


def card_cast(tiles, footer=None):
    im, d = new_card()
    tw, th, y0 = 540, 600, 240 if not footer else 190
    for i, t in enumerate(tiles):
        cx = round(960 + (i - (len(tiles) - 1) / 2) * 600)
        d.rounded_rectangle([(cx - tw // 2) * S, y0 * S, (cx + tw // 2) * S, (y0 + th) * S], 28 * S, fill=TEAL2)
        circle_avatar(im, cx, y0 + 140, 100, t["avatar"], TEAL2)
        d.text((cx * S, (y0 + 285) * S), t["name"], font=font(FONT_B, 68), fill="white", anchor="mm")
        text_block(d, t["role"], font(FONT, 42), cx, y0 + 345, 470, MINT, 1.25)
    if footer:
        d.text((960 * S, 930 * S), footer, font=font(FONT, 46), fill=MINT, anchor="mm")
    return [im]


def arrow(d, x0, y0, x1, y1, col, wpx=7, head=26):
    """Straight arrow (px at 1080p) with a filled head at (x1, y1)."""
    d.line([x0 * S, y0 * S, x1 * S, y1 * S], fill=col, width=wpx * S)
    import math as m
    ang = m.atan2(y1 - y0, x1 - x0)
    pts = [(x1, y1)]
    for da in (2.6, -2.6):
        pts.append((x1 + head * m.cos(ang + da), y1 + head * m.sin(ang + da)))
    d.polygon([(px * S, py * S) for px, py in pts], fill=col)


def card_rule(t):
    """The rule diagram for ONE ticket type; returns three reveal states."""
    def box(d, x0, x1, title, sub, fill, tcol, scol, y0=400, y1=640):
        d.rounded_rectangle([x0 * S, y0 * S, x1 * S, y1 * S], 26 * S, fill=fill)
        cx = (x0 + x1) // 2
        d.text((cx * S, (y0 + (66 if sub else 120)) * S), title, font=font(FONT_B, 48), fill=tcol, anchor="mm")
        if sub:
            text_block(d, sub, font(FONT, 34), cx, y0 + 112, x1 - x0 - 40, scol, 1.2)

    states = []
    for stage in (1, 2, 3):
        im, d = new_card()
        if t.get("title"):
            text_block(d, t["title"], font(FONT_B, 60), 960, 110, 1700, "white", 1.15)
        else:  # ticket type chip
            d.rounded_rectangle([80 * S, 215 * S, 250 * S, 285 * S], 35 * S, fill="white")
            d.text((165 * S, 250 * S), t["chip"], font=font(FONT_B, 44), fill=TEAL, anchor="mm")
            d.text((280 * S, 250 * S), t["chip_note"], font=font(FONT, 42), fill=MINT, anchor="lm")
        box(d, 80, 480, t["box1"], t["box1_sub"], (0xFB, 0xE7, 0xB5), (0x6B, 0x43, 0x00), (0x6B, 0x43, 0x00))
        if stage >= 2:
            arrow(d, 490, 520, 890, 520, "white")
            n = len(wrap_bal(d, t["arrow_label"], font(FONT, 36), 390))
            text_block(d, t["arrow_label"], font(FONT, 36), 690, 500 - n * 45, 390, "white", 1.25)
            box(d, 900, 1240, t["box2"], None, TEAL2, "white", MINT)
            d.rounded_rectangle([900 * S, 400 * S, 1240 * S, 640 * S], 26 * S, outline="white", width=4 * S)
            arrow(d, 1250, 520, 1330, 520, "white", head=22)
            box(d, 1340, 1840, t["box3"], t["box3_sub"], "white", TEAL, TEAL2)
        if stage >= 3:
            ax, bx = 1590, 280
            d.line([ax * S, 650 * S, ax * S, 770 * S], fill=AMBER, width=7 * S)
            d.line([ax * S, 770 * S, bx * S, 770 * S], fill=AMBER, width=7 * S)
            arrow(d, bx, 770, bx, 652, AMBER)
            lab = t["return_label"] if isinstance(t["return_label"], list) else [t["return_label"]]
            for k, ln in enumerate(lab):
                d.text(((ax + bx) // 2 * S, (815 + k * 52) * S), ln, font=font(FONT_B if k == 0 else FONT, 44 if k == 0 else 38),
                       fill=AMBER, anchor="mm")
        if stage >= 3 and t.get("types"):
            x, y, gap = 0, 905, 26
            f = font(FONT_B, 40)
            ws = [int(d.textlength(c, font=f)) // S + 60 for c in t["types"]]
            x = (W - (sum(ws) + gap * (len(ws) - 1))) // 2
            for c, w in zip(t["types"], ws):
                on = c == t["chip"]
                d.rounded_rectangle([x * S, y * S, (x + w) * S, (y + 68) * S], 34 * S, fill="white" if on else None,
                                    outline="white", width=3 * S)
                d.text(((x + w / 2) * S, (y + 34) * S), c, font=f, fill=TEAL if on else "white", anchor="mm")
                x += w + gap
            d.text((W // 2 * S, 1005 * S), t["types_caption"], font=font(FONT, 38), fill=MINT, anchor="mm")
        states.append(im)
    return states


def card_bullets(c):
    """Title plus rows of text. "reveal": true shows one more row per state (timed reveal); else one state.
    Row = string, or {"head": "...", "sub": "..."}. Optional "chip" (small pill above the title)."""
    rows = [r if isinstance(r, dict) else {"head": r} for r in c["bullets"]]
    states = []
    for k in (range(1, len(rows) + 1) if c.get("reveal") else [len(rows)]):
        im, d = new_card()
        y = 130
        if c.get("chip"):
            f = font(FONT_B, 40)
            w = int(d.textlength(c["chip"], font=f)) // S + 60
            d.rounded_rectangle([110 * S, y * S, (110 + w) * S, (y + 66) * S], 33 * S, fill="white")
            d.text(((110 + w / 2) * S, (y + 33) * S), c["chip"], font=f, fill=TEAL, anchor="mm")
            y += 100
        y = text_block(d, c["title"], font(FONT_B, 76), 960, y, 1700, "white", 1.15) + 40
        for r in rows[:k]:
            hh = 40 + 56 + (46 if r.get("sub") else 0)
            d.rounded_rectangle([110 * S, y * S, 1810 * S, (y + hh) * S], 22 * S, fill=TEAL2)
            d.ellipse([140 * S, (y + 28) * S, 172 * S, (y + 60) * S], fill=AMBER)
            d.text((200 * S, (y + 44) * S), r["head"], font=font(FONT_B, 46), fill="white", anchor="lm")
            if r.get("sub"):
                d.text((200 * S, (y + 100) * S), r["sub"], font=font(FONT, 36), fill=MINT, anchor="lm")
            y += hh + 22
        states.append(im)
    return states


def card_persona(c):
    im, d = new_card()
    y = text_block(d, c["title"], font(FONT_B, 96), 960, 150, 1560, "white", 1.15)
    ty = max(y + 70, 480)
    d.rounded_rectangle([330 * S, ty * S, 1590 * S, (ty + 260) * S], 32 * S, fill=TEAL2)
    circle_avatar(im, 480, ty + 130, 100, c["avatar"], TEAL2)
    d.text((620 * S, (ty + 90) * S), c["name"], font=font(FONT_B, 76), fill="white", anchor="lm")
    d.text((620 * S, (ty + 180) * S), c["role"], font=font(FONT, 42), fill=MINT, anchor="lm")
    f = font(FONT, 38)
    w = int(d.textlength(c["tag"], font=f)) // S + 60
    d.rounded_rectangle([(960 - w // 2) * S, (ty + 320) * S, (960 + w // 2) * S, (ty + 388) * S], 34 * S, outline=MINT, width=3 * S)
    d.text((960 * S, (ty + 354) * S), c["tag"], font=f, fill=MINT, anchor="mm")
    return [im]


def card_strike(c):
    """Rows that appear, then get struck through (two states)."""
    states = []
    for struck in (False, True):
        im, d = new_card()
        y = 330
        for r in c["rows"]:
            d.rounded_rectangle([360 * S, y * S, 1560 * S, (y + 160) * S], 32 * S, fill=TEAL2)
            f = font(FONT_B, 84)
            d.text((960 * S, (y + 80) * S), r, font=f, fill=GREY if struck else "white", anchor="mm")
            if struck:
                w = d.textlength(r, font=f)
                d.line([960 * S - w / 2 - 20 * S, (y + 84) * S, 960 * S + w / 2 + 20 * S, (y + 84) * S], fill=AMBER, width=10 * S)
            y += 210
        states.append(im)
    return states


def card_steps(c):
    """Left-to-right recap: boxes joined by arrows; one more box per state. tone: good | warn | alert."""
    tones = {"good": ("white", TEAL, TEAL2), "warn": (TEAL2, "white", MINT), "alert": ((0xFB, 0xE7, 0xB5), (0x6B, 0x43, 0x00), (0x6B, 0x43, 0x00))}
    steps, states = c["steps"], []
    bw, gap, y0, h = 520, 110, 340, 360
    x_first = (W - (len(steps) * bw + (len(steps) - 1) * gap)) // 2
    for k in range(1, len(steps) + 1):
        im, d = new_card()
        if c.get("chip"):
            f = font(FONT_B, 40)
            w = int(d.textlength(c["chip"], font=f)) // S + 60
            d.rounded_rectangle([x_first * S, 190 * S, (x_first + w) * S, 256 * S], 33 * S, fill="white")
            d.text(((x_first + w / 2) * S, 223 * S), c["chip"], font=f, fill=TEAL, anchor="mm")
        for i, st in enumerate(steps[:k]):
            x0 = x_first + i * (bw + gap)
            fill, tcol, scol = tones[st.get("tone", "good")]
            d.rounded_rectangle([x0 * S, y0 * S, (x0 + bw) * S, (y0 + h) * S], 28 * S, fill=fill)
            text_block(d, st["head"], font(FONT_B, 54), x0 + bw // 2, y0 + 55, bw - 50, tcol, 1.15)
            if st.get("sub"):
                text_block(d, st["sub"], font(FONT, 38), x0 + bw // 2, y0 + 200, bw - 50, scol, 1.2)
            if i:
                arrow(d, x0 - gap + 14, y0 + h // 2, x0 - 14, y0 + h // 2, "white", head=24)
        states.append(im)
    return states


def card_columns(c):
    """Three (or n) tiles with a head and a body; "reveal": true adds one tile per state."""
    cols, states = c["columns"], []
    tw, th, y0 = 540, 640, 220
    for k in (range(1, len(cols) + 1) if c.get("reveal") else [len(cols)]):
        im, d = new_card()
        if c.get("title"):
            text_block(d, c["title"], font(FONT_B, 64), 960, 100, 1700, "white", 1.15)
        for i, t in enumerate(cols[:k]):
            cx = round(960 + (i - (len(cols) - 1) / 2) * 600)
            d.rounded_rectangle([(cx - tw // 2) * S, y0 * S, (cx + tw // 2) * S, (y0 + th) * S], 28 * S, fill=TEAL2)
            y = text_block(d, t["head"], font(FONT_B, 50), cx, y0 + 40, 480, "white", 1.15) + 24
            for para in ([t["body"]] if isinstance(t["body"], str) else t["body"]):
                y = text_block(d, para, font(FONT, 38), cx, y, 470, MINT, 1.2) + 18
        states.append(im)
    return states


def left_rows(d, rows, y, fsize, x0=110, x1=1810, fill=TEAL2, head_bold=True):
    """Left-aligned wrapped rows with an amber dot; returns y below. rows are strings."""
    f = font(FONT_B if head_bold else FONT, fsize)
    for r in rows:
        lines = wrap(d, r, f, x1 - x0 - 140)
        hh = len(lines) * int(fsize * 1.22) + 36
        d.rounded_rectangle([x0 * S, y * S, x1 * S, (y + hh) * S], 22 * S, fill=fill)
        d.ellipse([(x0 + 30) * S, (y + 24) * S, (x0 + 58) * S, (y + 52) * S], fill=AMBER)
        for k, ln in enumerate(lines):
            d.text(((x0 + 100) * S, (y + 18 + k * int(fsize * 1.22)) * S), ln, font=f, fill="white", anchor="la")
        y += hh + 12
    return y


def card_built(c):
    """Title, rows, then an optional labelled block of rows; one state per row (timed reveal)."""
    rows, block = c["rows"], c.get("block")
    steps = [(i + 1, 0) for i in range(len(rows))] + ([(len(rows), j + 1) for j in range(len(block["rows"]))] if block else [])
    states = []
    for k, m in steps:
        im, d = new_card()
        y = text_block(d, c["title"], font(FONT_B, 64), 960, 55, 1700, "white", 1.15) + 22
        y = left_rows(d, rows[:k], y, 40)
        if m:
            y += 10
            f = font(FONT_B, 34)
            w = int(d.textlength(block["label"], font=f)) // S + 50
            d.rounded_rectangle([110 * S, y * S, (110 + w) * S, (y + 56) * S], 28 * S, outline=AMBER, width=3 * S)
            d.text(((110 + w / 2) * S, (y + 28) * S), block["label"], font=f, fill=AMBER, anchor="mm")
            left_rows(d, block["rows"][:m], y + 70, 36, fill=(0x08, 0x3E, 0x3A), head_bold=False)
        states.append(im)
    return states


def one_card(c):
    k = c["kind"]
    if k == "headline":
        return card_headline(c["title"], c["sub"])
    if k == "cast":
        return card_cast(c["tiles"], c.get("footer"))
    if k == "rule":
        return card_rule(c)
    if k == "bullets":
        return card_bullets(c)
    if k == "persona":
        return card_persona(c)
    if k == "strike":
        return card_strike(c)
    if k == "columns":
        return card_columns(c)
    if k == "steps":
        return card_steps(c)
    if k == "built":
        return card_built(c)
    raise ValueError(f"unknown card kind {k!r}")


def build_cards(cfg):
    """{shot id: ([PIL images at 2x], [weights])} for every card shot. A card is data: {"kind": ..., ...} with kinds
    headline, cast, rule, bullets, persona, strike, columns, built (see the functions above), or
    {"kind": "sequence", "parts": [card, ...], "weights": [w per state, flattened]} to chain cards.
    The shot's time is split across states by weight (default equal). New kind = one function + one line in one_card."""
    out = {}
    for s in cfg["shots"]:
        c = s.get("card")
        if c is None:
            continue
        ims = [im for p in c["parts"] for im in one_card(p)] if c["kind"] == "sequence" else one_card(c)
        w = c.get("weights") or [1] * len(ims)
        assert len(w) == len(ims), f"{s['id']}: {len(ims)} states vs {len(w)} weights"
        out[s["id"]] = (ims, w)
    return out


def contact(paths, dest, cols, tw):
    ims = [Image.open(p).convert("RGB") for p in paths]
    th = round(tw * ims[0].height / ims[0].width)
    rows = -(-len(ims) // cols)
    sheet = Image.new("RGB", (cols * (tw + 8) + 8, rows * (th + 8) + 8), (136, 136, 136))
    for i, im in enumerate(ims):
        sheet.paste(im.resize((tw, th), Image.LANCZOS), (8 + (i % cols) * (tw + 8), 8 + (i // cols) * (th + 8)))
    sheet.save(dest, quality=88)


def fill_facts(cfg):
    """Replace {key} in every string by cfg["facts"][key] (one place for numbers such as the test count). No facts, no change."""
    facts = cfg.get("facts") or {}
    def sub(o):
        if isinstance(o, str):
            for k, v in facts.items():
                o = o.replace("{" + k + "}", str(v))
            return o
        if isinstance(o, list):
            return [sub(x) for x in o]
        if isinstance(o, dict):
            return {k: sub(v) for k, v in o.items()}
        return o
    return sub(cfg) if facts else cfg


def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def main():
    global OUT
    script = arg("--script", "d4")
    d5 = script != "d4"     # every card-based draft (d5, d6, ...) uses the ElevenLabs/lines-file path
    cfg = json.loads((HERE / f"shots_{script}.json").read_text(encoding="utf-8"))
    cfg = fill_facts(cfg)
    keep_audio = "--keep-audio" in sys.argv
    frames = HERE / cfg["frames_dir"]
    cards_dir = HERE / "out" / f"{script}_cards"

    # cards only: no audio, no video
    if "--cards-only" in sys.argv:
        assert d5, "--cards-only is for card-based drafts (--script d5, d6, ...)"
        cards_dir.mkdir(parents=True, exist_ok=True)
        for p in cards_dir.glob("*.png"):
            p.unlink()
        paths = write_cards(cfg, cards_dir)
        contact(paths, cards_dir / "contact_cards.jpg", 3, 640)
        print("cards:", len(paths))
        return

    OUT = HERE / "out" / script if d5 else HERE / "out"
    OUT.mkdir(parents=True, exist_ok=True)
    for p in list(OUT.iterdir()):          # clean our own outputs only (out/ also holds d5, voice samples, stills)
        if p.is_dir() and (p.name.startswith("d") and p.name[1:].replace("_cards", "").isdigit() or p.name in ("voice_samples", "stills")) or (keep_audio and p.name == "audio"):
            continue
        shutil.rmtree(p) if p.is_dir() else p.unlink()
    for sub in ("audio", "comp", "crops"):
        (OUT / sub).mkdir(exist_ok=True)

    # 1. narration -> durs {shot id: seconds}, wavs {shot id: path}
    if d5:
        vdir = Path(arg("--voice-dir")).resolve()
        lines = [l.strip() for l in (HERE / cfg["lines_file"]).read_text(encoding="utf-8").splitlines()
                 if l.strip() and not l.startswith("#")]
        assert len(lines) == len(cfg["shots"]), f"{len(lines)} lines vs {len(cfg['shots'])} shots"
        wavs = {s["id"]: vdir / f"{s['id']}.wav" for s in cfg["shots"]}
        durs = {}
        for k, w in wavs.items():
            info = sf.info(w)
            assert info.samplerate == 24000 and info.channels == 1, f"{w}: need 24 kHz mono"
            durs[k] = info.frames / info.samplerate
    else:
        voice, times = parse_voice((HERE / cfg["script"]).resolve())
        lines = [{"id": s["id"], "text": voice[s["time"]]} for s in cfg["shots"]]
        (OUT / "audio" / "lines_d4.json").write_text(json.dumps(lines, indent=1), encoding="utf-8")
        if not keep_audio:
            run([PYTHON, "-I", HERE / "build_audio.py", OUT / "audio" / "lines_d4.json", OUT / "audio"])
        durs = json.loads((OUT / "audio" / "durations.json").read_text(encoding="utf-8"))
        wavs = {s["id"]: OUT / "audio" / f"{s['id']}.wav" for s in cfg["shots"]}
        slot = {t: secs(times[i + 1]) - secs(t) for i, t in enumerate(times[:-1])}

    # 2. timeline in whole frames; the audio track is built on the same frame grid
    xf = cfg.get("crossfade_frames") or round(cfg["crossfade_seconds"] * FPS)
    zoom = cfg.get("zoom", 0.03)
    cards = build_cards(cfg) if d5 else {}
    clips, track = [], []
    rate = 24000
    for s in cfg["shots"]:
        sid = s["id"]
        if d5:
            n = math.ceil((durs[sid] + (cfg["card_pad_seconds"] if "card" in s else cfg["pad_seconds"])) * FPS)
        else:   # max(narration + pad, the script's own slot, optional min)
            n = math.ceil(max(durs[sid] + cfg["pad_seconds"], slot[s["time"]], s.get("min_seconds", 0)) * FPS)
        wav, sr = sf.read(wavs[sid])
        assert sr == rate
        buf = np.zeros(round(n / FPS * rate), dtype="float32")
        buf[: len(wav)] = wav
        track.append(buf)
        if "card" in s:
            ims, wts = cards[sid]
            cut = [round(n * sum(wts[:i + 1]) / sum(wts)) for i in range(len(ims))]
            counts = [cut[0]] + [cut[i] - cut[i - 1] for i in range(1, len(ims))]
            for i, (im, c) in enumerate(zip(ims, counts)):
                png = OUT / "comp" / f"{sid}_{i}.png"
                im.save(png)
                clips.append({"png": png, "n": c, "zoom": 0.0, "shot": sid})
            continue
        imgs = s["images"]
        counts = [n]
        if len(imgs) >= 2:   # every image but the last gives its "frac" of the shot
            cut = [round(n * sum(i["frac"] for i in imgs[:k + 1])) for k in range(len(imgs) - 1)] + [n]
            counts = [cut[0]] + [cut[k] - cut[k - 1] for k in range(1, len(imgs))]
        for i, (img, c) in enumerate(zip(imgs, counts)):
            png = OUT / "comp" / f"{sid}_{i}.png"
            make_shot_image(frames, img, cfg["lower_third"] if s.get("lower_third") else None,
                            cfg["tag"], png, OUT / "crops" / f"{sid}_{i}.png")
            clips.append({"png": png, "n": c, "zoom": zoom, "push": img.get("push", [0, 1]), "xf": img.get("xf"), "shot": sid})
    ec = cfg["end_card"]
    n_end = round(ec["seconds"] * FPS)
    png = OUT / "comp" / "end.png"
    make_end_card(ec, png)
    clips.append({"png": png, "n": n_end, "zoom": 0.0, "shot": "end"})
    track.append(np.zeros(round(n_end / FPS * rate), dtype="float32"))

    # 3. audio: concat, loudnorm (two-pass, -16 LUFS), AAC
    sf.write(OUT / "narration_raw.wav", np.concatenate(track), rate)
    ln = "loudnorm=I=-16:TP=-1.5:LRA=11"
    p = subprocess.run(["ffmpeg", "-hide_banner", "-i", OUT / "narration_raw.wav", "-af", ln + ":print_format=json",
                        "-f", "null", "-"], capture_output=True, text=True, check=True)
    m = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p.stderr, re.S).group(0))
    ln2 = (ln + f":measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
           f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", OUT / "narration_raw.wav", "-af", ln2,
         "-ar", "48000", "-c:a", "aac", "-b:a", "192k", OUT / "narration.m4a"])

    # 4. video: zoompan per clip, xfade chain, one encode
    mp4 = HERE / "out" / f"earned_autonomy_{script}.mp4"   # finals sit in out/, work files in out/<script>/
    cmd, fc = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"], []
    for i, c in enumerate(clips):
        last = i == len(clips) - 1
        length = c["n"] + (0 if last else (clips[i + 1].get("xf") or xf))   # overlap = the NEXT clip's crossfade
        p0, p1 = c.get("push", [0, 1])   # share of the slow push-in this clip covers (lets one frame span two clips)
        z = f"1+{c['zoom']}*({p0}+{p1 - p0}*on/{length - 1})" if c["zoom"] else "1"
        cmd += ["-i", c["png"]]
        fc.append(f"[{i}:v]zoompan=z='{z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
                  f":d={length}:s={W}x{H}:fps={FPS},format=yuv420p,setsar=1[v{i}]")
    prev, cum = "v0", 0
    for i in range(1, len(clips)):
        cum += clips[i - 1]["n"]
        fc.append(f"[{prev}][v{i}]xfade=transition=fade:duration={(clips[i].get('xf') or xf) / FPS}:offset={cum / FPS}[x{i}]")
        prev = f"x{i}"
    cmd += ["-i", OUT / "narration.m4a", "-filter_complex", ";".join(fc), "-map", f"[{prev}]",
            "-map", f"{len(clips)}:a", "-c:v", "libx264", "-crf", "18", "-preset", "medium",
            "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "copy", "-movflags", "+faststart", mp4]
    run(cmd)

    # 5. contact sheet: one frame per clip (shot, or each image / reveal state), mid-clip
    total = sum(c["n"] for c in clips) / FPS
    starts, cum = [], 0
    for c in clips:
        starts.append(cum + c["n"] * 0.5)
        cum += c["n"]
    sel = "+".join(f"eq(n\\,{round(x)})" for x in starts)
    cols = 6 if d5 else 5
    rows = -(-len(clips) // cols)
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", mp4,
         "-vf", f"select='{sel}',scale={512 if not d5 else 420}:-1,tile={cols}x{rows}:padding=6:color=0x888888",
         "-frames:v", "1", "-q:v", "3", HERE / "out" / f"contact_{script}.jpg"])
    print(f"done: {total:.2f} s planned; shots={len(cfg['shots'])}")


def write_cards(cfg, dest):
    """Write the d5 explainer cards (1080p PNGs) and the end card; return the paths in order."""
    paths = []
    for sid, (ims, _w) in build_cards(cfg).items():
        for i, im in enumerate(ims):
            p = dest / (f"card_{sid}.png" if len(ims) == 1 else f"card_{sid}_{i + 1}.png")
            im.resize((W, H), Image.LANCZOS).save(p)
            paths.append(p)
    p = dest / "card_end.png"
    make_end_card(cfg["end_card"], dest / "_end2x.png")
    Image.open(dest / "_end2x.png").resize((W, H), Image.LANCZOS).save(p)
    (dest / "_end2x.png").unlink()
    paths.append(p)
    return paths


if __name__ == "__main__":
    main()
