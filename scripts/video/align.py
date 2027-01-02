"""Finds when each word of a take is spoken (local Whisper), as take.words.json next to it. Usage: align.py take.wav"""
import json, re, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel

f = sys.argv[1]
pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ar", "16000", "-ac", "1", "-f", "f32le", "-"], capture_output=True, check=True).stdout
model = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=4)
segs, _ = model.transcribe(np.frombuffer(pcm, np.float32), word_timestamps=True, language="en", condition_on_previous_text=False)
w = [{"w": x.word.strip(), "s": round(float(x.start), 2), "e": round(float(x.end), 2)} for s in segs for x in s.words]
# Whisper can split "$1,800" into "$1" and ",800": put it back together.
for i in range(len(w) - 1, 0, -1):
    if re.match(r",\d{3}", w[i]["w"]) and re.search(r"\d$", w[i - 1]["w"]):
        w[i - 1]["w"] += w[i]["w"]; w[i - 1]["e"] = w[i]["e"]; del w[i]
# Whisper can write a number twice ("50. 50."). Nobody says one in under 0.2 seconds, right after the last: drop the echo.
for i in range(len(w) - 1, 0, -1):
    if w[i]["w"] == w[i - 1]["w"] and re.search(r"\d", w[i]["w"]) and w[i]["s"] - w[i - 1]["e"] < 0.02 and w[i]["e"] - w[i]["s"] < 0.2:
        w[i - 1]["e"] = w[i]["e"]; del w[i]
# Whisper can make up a closing line ("All rights reserved.") in the silence at the end. Nobody says words in under 0.12 seconds each.
last = next((i for i in range(len(w) - 2, -1, -1) if w[i]["w"][-1:] in ".?!"), None)
if last is not None and w[-1]["e"] - w[last + 1]["s"] < 0.12 * (len(w) - last - 1):
    del w[last + 1:]
# Whisper can hand a pause to the word after it, which would change the scene too early: start that word when the pause ends.
log = subprocess.run(["ffmpeg", "-hide_banner", "-i", f, "-af", "silencedetect=n=-38dB:d=0.18", "-f", "null", "-"], capture_output=True, text=True).stderr
starts, ends = ([float(x) for x in re.findall(rf"silence_{k}: ([\d.]+)", log)] for k in ("start", "end"))
for a, b in zip(starts, ends):
    for i, x in enumerate(w):
        if x["s"] < a + 0.05 and x["e"] > b - 0.05 and i and b - x["s"] > 0.15:
            w[i - 1]["e"], x["s"] = round(max(w[i - 1]["e"], a), 2), round(b - 0.03, 2)
            x["e"] = max(x["e"], round(x["s"] + 0.08, 2))
            if i + 1 < len(w):
                w[i + 1]["s"] = max(w[i + 1]["s"], x["e"])
json.dump(w, open(re.sub(r"\.wav$", ".words.json", f), "w"))
