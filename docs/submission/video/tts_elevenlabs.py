"""Render narration line by line with an ElevenLabs stock voice (copied from the Cafe con Fe reels tool, English).

Usage (any Python 3 with numpy; soundfile no longer needed, 10 Dec 2026):
  python tts_elevenlabs.py <narration.txt> <out_dir> <label> <voice_id | voice map> [speed] [stability]
A voice map gives lines to different voices, e.g. "default=HOST_ID,4=PASTOR_ID,7=PASTOR_ID" (1-based line numbers).
Needs env var ELEVENLABS_API_KEY (never printed). Writes <out_dir>/<label>/sNN.wav (24 kHz mono)
and <out_dir>/<label>/timings.json, the same layout build_reel.py reads from tts_kokoro.py.
Each line is sent with the previous and next lines as context so the intonation flows across clips.
"""
import json, os, sys, time, urllib.error, urllib.request, wave
import numpy as np

SR = 24000
MODEL = os.environ.get("ELEVEN_MODEL", "eleven_multilingual_v2")
narr, out_dir, label, voice_id = sys.argv[1:5]
speed = float(sys.argv[5]) if len(sys.argv) > 5 else 0.9
stability = float(sys.argv[6]) if len(sys.argv) > 6 else 0.6
key = os.environ["ELEVENLABS_API_KEY"]
vmap = dict(kv.split("=", 1) for kv in voice_id.split(",")) if "=" in voice_id else {"default": voice_id}
lines = [l.strip() for l in open(narr, encoding="utf-8") if l.strip() and not l.startswith("#")]
vdir = os.path.join(out_dir, label)
os.makedirs(vdir, exist_ok=True)


def tts(i):
    body = {
        "text": lines[i],
        "model_id": MODEL,
        "language_code": "en",
        "previous_text": " ".join(lines[max(0, i - 2):i]) or None,
        "next_text": " ".join(lines[i + 1:i + 3]) or None,
        "voice_settings": {"stability": stability, "similarity_boost": 0.8, "style": 0.0,
                           "use_speaker_boost": True, "speed": speed},
    }
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{vmap.get(str(i + 1), vmap['default'])}?output_format=pcm_24000",
        data=json.dumps(body).encode(), method="POST",
        headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/pcm"})
    for attempt in range(6):  # Starter plan allows 3 concurrent requests; back off on 429
        try:
            raw = urllib.request.urlopen(req, timeout=120).read()
            break
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 5:
                raise
            time.sleep(3 * (attempt + 1))
    return np.frombuffer(raw, dtype="<i2").astype(np.float32).copy() / 32768.0


ONLY = {int(x) for x in os.environ.get("ONLY_LINES", "").split(",") if x.strip()}  # re-record only these 1-based lines
old = {m["i"]: m for m in json.load(open(os.path.join(vdir, "timings.json"), encoding="utf-8"))} if ONLY else {}
meta = []
for i, text in enumerate(lines):
    if ONLY and (i + 1) not in ONLY:
        meta.append({**old[i + 1], "text": text}); continue
    a = tts(i)
    idx = np.where(np.abs(a) > 0.01)[0]  # trim edge silence; the builder sets the gaps
    if len(idx):
        a = a[max(0, idx[0] - 600): min(len(a), idx[-1] + 2400)]
    f = os.path.join(vdir, f"s{i + 1:02d}.wav")
    n_in, n_out = min(len(a) // 4, 192), min(len(a) // 4, 480)  # 8 ms / 20 ms fades: no click at clip edges
    a[:n_in] *= np.linspace(0, 1, n_in); a[len(a) - n_out:] *= np.linspace(1, 0, n_out)
    with wave.open(f, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())
    meta.append({"i": i + 1, "text": text, "file": f, "dur": round(len(a) / SR, 3)})
    print(label, i + 1, round(len(a) / SR, 2), "s", flush=True)
json.dump(meta, open(os.path.join(vdir, "timings.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(label, "total speech", round(sum(m["dur"] for m in meta), 2), "s")
