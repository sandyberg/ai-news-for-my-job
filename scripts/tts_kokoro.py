"""Render a text file to speech with Kokoro (open-weight TTS model, runs locally; nothing leaves the machine).
Usage: .tts/bin/python scripts/tts_kokoro.py <in.txt> <out.wav> [voice] [speed]
Paragraphs (blank-line separated) are spoken one at a time with a short pause between them.
Setup: scripts/setup-voice.sh (Python venv in .tts/ plus the model files in .tts/models/).
"""
import sys, pathlib
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

src, dst = sys.argv[1], sys.argv[2]
voice = sys.argv[3] if len(sys.argv) > 3 else "af_heart"
speed = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
models = pathlib.Path(__file__).resolve().parent.parent / ".tts" / "models"
k = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
if voice not in k.get_voices():
    sys.exit(f"unknown voice {voice}; try one of: {', '.join(sorted(k.get_voices()))}")
paras = [p.strip() for p in pathlib.Path(src).read_text().split("\n\n") if p.strip()]
chunks, rate = [], 24000
for p in paras:
    audio, rate = k.create(p, voice=voice, speed=speed, lang="en-us")
    chunks += [audio, np.zeros(int(rate * 0.6), dtype=audio.dtype)]
sf.write(dst, np.concatenate(chunks), rate)
