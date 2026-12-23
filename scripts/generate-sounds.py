#!/usr/bin/env python3
"""Generate Antara's built-in notification tones (public/sounds/*.ogg).

The tones are synthesized from scratch so they carry no third-party license.
Requires ffmpeg with libvorbis; the generated .ogg files are committed so
normal builds never need to run this script.
"""

import math
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

SAMPLE_RATE = 44100
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "sounds"


def render(duration, partials):
    """Mix sine partials into mono float samples.

    Each partial is (frequency, start, length, amplitude, decay_tau) where a
    callable frequency is allowed for sweeps: frequency(t_in_partial).
    """
    total = int(duration * SAMPLE_RATE)
    samples = [0.0] * total
    for spec in partials:
        freq, start, length, amp, tau = spec
        offset = int(start * SAMPLE_RATE)
        count = min(int(length * SAMPLE_RATE), total - offset)
        if count <= 0:
            continue
        attack = max(1, int(0.004 * SAMPLE_RATE))
        release = max(1, int(0.015 * SAMPLE_RATE))
        phase = 0.0
        for i in range(count):
            t = i / SAMPLE_RATE
            f = freq(t) if callable(freq) else freq
            phase += 2.0 * math.pi * f / SAMPLE_RATE
            env = math.exp(-t / tau)
            if i < attack:
                env *= i / attack
            if i > count - release:
                env *= max(0.0, (count - i) / release)
            samples[offset + i] += amp * env * math.sin(phase)
    peak = max((abs(s) for s in samples), default=1.0) or 1.0
    scale = 0.85 / peak
    return [max(-1.0, min(1.0, s * scale)) for s in samples]


def write_wav(path, samples):
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        frames = b"".join(
            struct.pack("<h", int(round(s * 32767))) for s in samples
        )
        wav.writeframes(frames)


def drop_sweep(start_hz, end_hz, length):
    ratio = end_hz / start_hz
    return lambda t: start_hz * (ratio ** (min(t, length) / length))


def build():
    tones = {
        "chime": render(
            0.8,
            [
                (987.77, 0.0, 0.5, 0.8, 0.15),
                (1318.51, 0.16, 0.6, 0.7, 0.18),
            ],
        ),
        "ping": render(0.32, [(1567.98, 0.0, 0.3, 1.0, 0.07)]),
        "drop": render(
            0.42,
            [
                (drop_sweep(900.0, 300.0, 0.3), 0.0, 0.34, 1.0, 0.11),
                (drop_sweep(1800.0, 600.0, 0.3), 0.0, 0.34, 0.18, 0.06),
            ],
        ),
    }

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        sys.exit("ffmpeg is required to encode .ogg tones")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="antara-sounds-") as tmp:
        for name, samples in tones.items():
            wav_path = Path(tmp) / f"{name}.wav"
            ogg_path = OUT_DIR / f"{name}.ogg"
            write_wav(wav_path, samples)
            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-loglevel",
                    "error",
                    "-i",
                    str(wav_path),
                    "-c:a",
                    "libvorbis",
                    "-q:a",
                    "4",
                    str(ogg_path),
                ],
                check=True,
            )
            print(f"wrote {ogg_path.relative_to(OUT_DIR.parent.parent)}")


if __name__ == "__main__":
    build()
