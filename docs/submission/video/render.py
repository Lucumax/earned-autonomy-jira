"""Render the draft-4 demo video (~1:40) from still frames plus Kokoro narration.
Rebuild from scratch, from anywhere (Windows, Git Bash; ffmpeg on PATH):
    C:/ttsv/kokoro/Scripts/python.exe -I docs/submission/video/render.py [--keep-audio]
Reads shots_d4.json and the top table of ../VIDEO_SCRIPT.md (Voice column, verbatim; each shot
holds for max(narration + 0.5 s, the script's Time slot), so the cut runs to the script's 1:37 end card).
Writes out/ (git-ignored): audio/, comp/, earned_autonomy_d4.mp4, contact_d4.jpg, crops/*.png.
--keep-audio reuses out/audio/*.wav (skips Kokoro); needs Pillow, numpy, soundfile in the venv.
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
OUT = HERE / "out"
FPS = 30
S = 2                      # composite scale: 3840x2160, downscaled by zoompan to 1920x1080
W, H = 1920, 1080
BG = (0xF4, 0xF5, 0xF7)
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
    f = min(1760 / w, 900 / h, 3.0) * S
    big = crop.resize((round(w * f), round(h * f)), Image.LANCZOS)
    big = big.filter(ImageFilter.UnsharpMask(radius=1 * S, percent=60, threshold=0))  # light, keeps 3x text crisp
    dy = 36 * S if img.get("chip") else 0   # room for the chip above the crop
    cy = H * S // 2 + dy // 2
    canvas = Image.new("RGBA", (W * S, H * S), BG + (255,))
    shadowed(canvas, big, W * S // 2, cy)
    if img.get("chip"):     # label chip: top-left, just above the crop (never over its text)
        bar(canvas, img["chip"], W * S // 2 - big.width // 2, cy - big.height // 2 - 16 * S - 56 * S, size=34, h=56, pad=22)
    if img.get("caption"):  # caption bar centred under the crop
        bar(canvas, img["caption"], W * S // 2, cy + big.height // 2 + 20 * S, size=30, h=56, pad=22, centre=True)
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


def main():
    cfg = json.loads((HERE / "shots_d4.json").read_text(encoding="utf-8"))
    keep_audio = "--keep-audio" in sys.argv
    frames = HERE / cfg["frames_dir"]
    if OUT.exists():
        for p in OUT.iterdir():
            if keep_audio and p.name == "audio":
                continue
            shutil.rmtree(p) if p.is_dir() else p.unlink()
    (OUT / "audio").mkdir(parents=True, exist_ok=True)
    (OUT / "comp").mkdir(exist_ok=True)
    (OUT / "crops").mkdir(exist_ok=True)

    # 1. narration
    voice, times = parse_voice((HERE / cfg["script"]).resolve())
    lines = [{"id": s["id"], "text": voice[s["time"]]} for s in cfg["shots"]]
    (OUT / "audio" / "lines_d4.json").write_text(json.dumps(lines, indent=1), encoding="utf-8")
    if not keep_audio:
        run([PYTHON, "-I", HERE / "build_audio.py", OUT / "audio" / "lines_d4.json", OUT / "audio"])
    durs = json.loads((OUT / "audio" / "durations.json").read_text(encoding="utf-8"))

    # 2. timeline in whole frames; audio built to the same frame grid
    xf = round(cfg["crossfade_seconds"] * FPS)
    clips, track = [], []          # clips: dict(png, n)
    rate = 24000
    # shot length = max(narration + pad, the script's own slot: next row's Time minus this row's)
    slot = {t: secs(times[i + 1]) - secs(t) for i, t in enumerate(times[:-1])}
    nfr = {s["id"]: math.ceil(max(durs[s["id"]] + cfg["pad_seconds"], slot[s["time"]], s.get("min_seconds", 0)) * FPS) for s in cfg["shots"]}
    for s in cfg["shots"]:
        n = nfr[s["id"]]
        wav, sr = sf.read(OUT / "audio" / f"{s['id']}.wav")
        assert sr == rate
        buf = np.zeros(round(n / FPS * rate), dtype="float32")
        buf[: len(wav)] = wav
        track.append(buf)
        imgs = s["images"]
        counts = [n]
        if len(imgs) == 2:
            n1 = round(imgs[0]["frac"] * n)
            counts = [n1, n - n1]
        for i, (img, c) in enumerate(zip(imgs, counts)):
            png = OUT / "comp" / f"{s['id']}_{i}.png"
            make_shot_image(frames, img, cfg["lower_third"] if s.get("lower_third") else None,
                            cfg["tag"], png, OUT / "crops" / f"{s['id']}_{i}.png")
            clips.append({"png": png, "n": c, "shot": s["id"]})
    ec = cfg["end_card"]
    n_end = round(ec["seconds"] * FPS)
    png = OUT / "comp" / "end.png"
    make_end_card(ec, png)
    clips.append({"png": png, "n": n_end, "shot": "end"})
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
    cmd, fc = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"], []
    for i, c in enumerate(clips):
        last = i == len(clips) - 1
        length = c["n"] + (0 if last else xf)
        cmd += ["-i", c["png"]]
        fc.append(f"[{i}:v]zoompan=z='1+0.03*on/{length - 1}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
                  f":d={length}:s={W}x{H}:fps={FPS},format=yuv420p,setsar=1[v{i}]")
    prev, cum = "v0", 0
    for i in range(1, len(clips)):
        cum += clips[i - 1]["n"]
        fc.append(f"[{prev}][v{i}]xfade=transition=fade:duration={xf / FPS}:offset={cum / FPS}[x{i}]")
        prev = f"x{i}"
    cmd += ["-i", OUT / "narration.m4a", "-filter_complex", ";".join(fc), "-map", f"[{prev}]",
            "-map", f"{len(clips)}:a", "-c:v", "libx264", "-crf", "18", "-preset", "medium",
            "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "copy", "-movflags", "+faststart",
            OUT / "earned_autonomy_d4.mp4"]
    run(cmd)

    # 5. contact sheet: one frame per clip (shot, or each image of a two-image shot), 5x4 tile
    total = sum(c["n"] for c in clips) / FPS
    starts, cum = [], 0
    for c in clips:
        starts.append(cum + c["n"] * 0.5)
        cum += c["n"]
    sel = "+".join(f"eq(n\\,{round(x)})" for x in starts)
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", OUT / "earned_autonomy_d4.mp4",
         "-vf", f"select='{sel}',scale=512:-1,tile=5x4:padding=6:color=0x888888", "-frames:v", "1", "-q:v", "3",
         OUT / "contact_d4.jpg"])
    print(f"done: {total:.2f} s planned; shots={len(cfg['shots'])}")


if __name__ == "__main__":
    main()
