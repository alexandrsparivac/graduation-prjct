"""Small private HTTP worker that keeps the Bark TTS model (suno-ai/bark) in memory."""
from __future__ import annotations

import hmac
import io
import json
import os
import re
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import numpy as np

MAX_TEXT_CHARS = 8000
MAX_CHUNK_CHARS = 220
TOKEN = os.environ.get("BARK_SERVICE_TOKEN", "")
MODEL_NAME = os.environ.get("BARK_MODEL", "v2")
if not TOKEN:
    raise RuntimeError("Set BARK_SERVICE_TOKEN before starting the Bark worker")
if os.environ.get("BARK_USE_SMALL_MODELS") == "1":
    os.environ["SUNO_USE_SMALL_MODELS"] = "1"

print(f"Loading Bark model set: {MODEL_NAME}", flush=True)
from bark import SAMPLE_RATE, generate_audio  # noqa: E402  (slow import, after env flags)
from bark.generation import preload_models  # noqa: E402

preload_models()
INFERENCE = threading.BoundedSemaphore(1)

# Native Bark voice presets exist for these languages (v2 prompt library).
PRESET_LANGUAGES = {
    "en", "de", "fr", "es", "it", "pl", "pt", "ru", "tr", "zh", "ja", "ko", "hi",
}
# Bark drives the language from the text; the preset only biases the speaker's
# timbre. Languages without a native v2 preset reuse the closest-sounding one.
FALLBACK_LANGUAGE = {
    "nl": "de", "sv": "de", "no": "de", "da": "de", "fi": "de",
    "cs": "pl", "hu": "de", "el": "tr", "uk": "ru", "ro": "it",
    "ar": "en", "he": "en",
}
# Community convention: speaker_9 reads female, speaker_6 reads male.
SPEAKER_INDEX = {"female": "9", "male": "6"}
SENTENCE_SPLIT = re.compile(r"(?<=[.!?。！？؛؟…])\s+|\n+")


def resolve_preset(language: str, voice: str) -> str:
    lang = FALLBACK_LANGUAGE.get(language, language)
    if lang not in PRESET_LANGUAGES:
        lang = "en"
    speaker = SPEAKER_INDEX.get(voice, SPEAKER_INDEX["female"])
    return f"{MODEL_NAME}/{lang}_speaker_{speaker}"


def chunk_text(text: str) -> list[str]:
    chunks: list[str] = []
    current = ""
    for sentence in SENTENCE_SPLIT.split(text):
        sentence = sentence.strip()
        if not sentence:
            continue
        if len(sentence) > MAX_CHUNK_CHARS:
            # Very long unsplit sentence: hard-wrap on word boundaries.
            for word in sentence.split(" "):
                if current and len(current) + 1 + len(word) > MAX_CHUNK_CHARS:
                    chunks.append(current)
                    current = word
                else:
                    current = f"{current} {word}".strip()
            continue
        if current and len(current) + 1 + len(sentence) > MAX_CHUNK_CHARS:
            chunks.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        chunks.append(current)
    return chunks


def to_frames(audio: np.ndarray) -> bytes:
    pcm = np.clip(audio, -1.0, 1.0)
    return (pcm * 32767.0).astype("<i2").tobytes()


def frames_to_wav(frames: bytes) -> bytes:
    with io.BytesIO() as buffer:
        with wave.open(buffer, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(SAMPLE_RATE)
            wav.writeframes(frames)
        return buffer.getvalue()


class Handler(BaseHTTPRequestHandler):
    server_version = "BarkWorker/1.0"

    def respond(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path != "/tts":
            self.respond(404, {"error": "not_found"})
            return
        supplied = self.headers.get("Authorization", "").removeprefix("Bearer ")
        if not hmac.compare_digest(supplied, TOKEN):
            self.respond(401, {"error": "unauthorized"})
            return

        params = parse_qs(parsed.query)
        language = params.get("language", ["en"])[0].lower().split("-")[0]
        voice = params.get("voice", ["female"])[0].lower()
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            self.respond(400, {"error": "invalid_text"})
            return
        text = self.rfile.read(length).decode("utf-8", "replace").strip() if length else ""
        if not text or len(text) > MAX_TEXT_CHARS:
            self.respond(400, {"error": "invalid_text"})
            return
        if language not in PRESET_LANGUAGES and language not in FALLBACK_LANGUAGE:
            self.respond(400, {"error": "invalid_language"})
            return
        if not INFERENCE.acquire(blocking=False):
            self.respond(429, {"error": "speech_rate_limited"})
            return

        try:
            preset = resolve_preset(language, voice)
            # Chunked generation: long texts stay within Bark's practical prompt
            # length; every chunk shares SAMPLE_RATE so the frames concatenate 1:1.
            frames = b"".join(to_frames(generate_audio(chunk, history_prompt=preset))
                              for chunk in chunk_text(text))
            body = frames_to_wav(frames)
            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
        except Exception:
            self.respond(503, {"error": "speech_unavailable"})
        finally:
            INFERENCE.release()

    def log_message(self, format: str, *args: object) -> None:
        print("Bark worker: " + (format % args), flush=True)


if __name__ == "__main__":
    host = os.environ.get("BARK_HOST", "0.0.0.0")
    port = int(os.environ.get("BARK_PORT", "8764"))
    print(f"Bark worker listening on {host}:{port} (SAMPLE_RATE={SAMPLE_RATE})", flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
