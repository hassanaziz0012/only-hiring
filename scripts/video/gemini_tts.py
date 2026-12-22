"""Speaks a script in one take with Gemini 3.8 Flash TTS and writes a 24 kHz wav. Then run align.py on it for word timings.

  secrets run -e GEMINI_API_KEY=GEMINI_API_KEY_1 -- python3 scripts/video/gemini_tts.py script.txt take.wav [voice_id]
Free tier: 10 requests a day, 3 a minute. Write the script the way people talk; <giggle>, <gasp>, <pff>, <sigh> and
<short pause> work inline, and CAPITALS stress a word. No style prompt on purpose: long ones make the voice drift.
"""
import base64, json, os, sys, urllib.error, urllib.request

VOICE = "voice_div75yj4s8un"  # "1c-cuter", designed 2026-12-22. Google deletes a voice after a year without use.
text = open(sys.argv[1]).read().strip()
body = {
    "model": "gemini-3.8-flash-tts",
    "input": [{"type": "user_input", "content": [{"type": "text", "text": text}]}],
    "response_format": {"type": "audio"},
    "generation_config": {"speech_config": [{"voice": sys.argv[3] if len(sys.argv) > 3 else VOICE}]},
}
req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/interactions", json.dumps(body).encode(), {"x-goog-api-key": os.environ["GEMINI_API_KEY"], "Content-Type": "application/json"})
try:
    res = json.load(urllib.request.urlopen(req, timeout=100))
except urllib.error.HTTPError as e:
    sys.exit(f"Gemini {e.code}: {e.read().decode()[:400]}")
audio = [c["data"] for s in res["steps"] if s.get("type") == "model_output" for c in s["content"] if c.get("type") == "audio"]
open(sys.argv[2], "wb").write(base64.b64decode(audio[-1]))
