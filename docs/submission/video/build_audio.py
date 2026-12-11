"""Render the narration line by line with Kokoro (af_heart) via kokoro-onnx.

Usage: C:/ttsv/kokoro/Scripts/python.exe -I build_audio.py lines.json out_dir
lines.json: [{"id": "b01", "text": "..."}, ...]. Writes out_dir/<id>.wav (24 kHz mono)
and out_dir/durations.json {id: seconds}. Synthetic voice: disclose it.
"""
import json
import sys
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro

MODELS = Path("C:/ttsv/models")


def main() -> None:
    lines = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    out = Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    k = Kokoro(str(MODELS / "kokoro-v1.0.onnx"), str(MODELS / "voices-v1.0.bin"))
    durations = {}
    for line in lines:
        samples, sr = k.create(line["text"], voice="af_heart", speed=1.0, lang="en-us")
        sf.write(out / f"{line['id']}.wav", samples, sr)
        durations[line["id"]] = round(len(samples) / sr, 3)
        print(line["id"], durations[line["id"]])
    (out / "durations.json").write_text(json.dumps(durations, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
