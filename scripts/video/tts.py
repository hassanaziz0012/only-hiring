"""Speaks each line of a JSON job with Kokoro (local, free, CPU) and writes a wav plus word timings per line.

  python tts.py job.json      job.json: {"out": "dir", "voice": "af_heart", "speed": 1.05, "lines": ["text", ...]}
Writes <out>/line-N.wav (24 kHz mono) and <out>/words.json: [[{"w": "word", "s": start, "e": end}, ...], ...] in seconds.
Run by make.mjs with the venv in ~/.cache/onlyhiring-video (see the README). The model is cached there, too.
"""
import json, os, sys

cache = os.environ.get("ONLYHIRING_VIDEO_CACHE", os.path.expanduser("~/.cache/onlyhiring-video"))
os.environ.setdefault("HF_HOME", os.path.join(cache, "hf"))

import numpy as np
import soundfile as sf
from kokoro import KPipeline

job = json.load(open(sys.argv[1]))
os.makedirs(job["out"], exist_ok=True)
pipe = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")  # American English
RATE = 24000
all_words = []
for n, text in enumerate(job["lines"]):
    audio, words, offset = [], [], 0.0
    for r in pipe(text, voice=job.get("voice", "af_heart"), speed=job.get("speed", 1.0), split_pattern=None):
        a = r.audio.numpy() if hasattr(r.audio, "numpy") else np.asarray(r.audio)
        for t in r.tokens or []:
            if not t.text.strip() or t.start_ts is None or t.end_ts is None:
                continue
            if not any(c.isalnum() for c in t.text):
                continue
            words.append({"w": t.text, "s": round(offset + t.start_ts, 3), "e": round(offset + t.end_ts, 3)})
        audio.append(a)
        offset += len(a) / RATE
    wav = np.concatenate(audio)
    sf.write(os.path.join(job["out"], f"line-{n}.wav"), wav, RATE)
    all_words.append(words)
json.dump(all_words, open(os.path.join(job["out"], "words.json"), "w"))
