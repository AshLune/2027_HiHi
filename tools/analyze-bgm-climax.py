#!/usr/bin/env python3
"""Detect the first-lap musical climax and generate js/bgmClimax.js.

The embedded 跨越2027 module should have its `2027` bloom (the moment the bold
display is fully formed) land on the moment the music reaches its climax, not
merely on the nearest strong beat. For the current BGM the first-lap climax is
the big sub-bass re-entry after the quiet break around 59.7-60.1s (the drop at
about 60.2s), followed by the full-band peak around 60.8s.

This tool finds that drop onset (the transient / spectral-flux peak at the
start of the sub-bass re-entry) and the following full-band peak, then writes
them to js/bgmClimax.js. The runtime pairs that anchor with the audio-element
clock; when no climax anchor is inside the allowed shift window the show falls
back to the previous launch-on-strong-beat snapping.

Requires numpy and ffmpeg. ffmpeg is looked up via --ffmpeg, the FFMPEG
environment variable or PATH; if it is not installed system-wide, the bundled
binary from `pip install imageio-ffmpeg` is used automatically.

Usage:
    python tools/analyze-bgm-climax.py
    python tools/analyze-bgm-climax.py --ffmpeg /path/to/ffmpeg --window-start 50 --window-end 65
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 22050
WIN = 1024
HOP = 128
SUB_BAND = (20.0, 150.0)
FULL_BAND = (20.0, 11000.0)
LOOKBACK_SEC = 0.08
SUB_SMOOTH_SEC = 0.04
FULL_SMOOTH_SEC = 0.12
SUB_RISE_MIN_DB = 25.0
REFINE_BEFORE_SEC = 0.08
REFINE_AFTER_SEC = 0.02
PEAK_SEARCH_SEC = 1.0


def decode_with_ffmpeg(path: Path, ffmpeg: str, sr: int) -> np.ndarray:
    cmd = [
        ffmpeg,
        "-v",
        "error",
        "-i",
        str(path),
        "-ac",
        "1",
        "-ar",
        str(sr),
        "-f",
        "f32le",
        "-",
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if proc.returncode != 0:
        raise SystemExit(
            "ffmpeg could not decode the audio:\n" + proc.stderr.decode("utf-8", "replace")
        )
    mono = np.frombuffer(proc.stdout, dtype="<f4").astype(np.float32)
    if mono.size == 0:
        raise SystemExit("ffmpeg decoded zero samples; check the input file.")
    return mono


def find_ffmpeg(explicit: str | None) -> str | None:
    for candidate in (explicit, os.environ.get("FFMPEG"), shutil.which("ffmpeg")):
        if candidate and Path(candidate).is_file():
            return candidate
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).is_file():
            return exe
    except Exception:
        pass
    return None


def smooth(values: np.ndarray, frames: int) -> np.ndarray:
    frames = max(1, int(frames))
    if frames == 1:
        return values.copy()
    kernel = np.ones(frames, dtype=np.float64) / frames
    return np.convolve(values, kernel, mode="same")


def band_level_db(spec: np.ndarray, freqs: np.ndarray, band: tuple[float, float]) -> np.ndarray:
    mask = (freqs >= band[0]) & (freqs < band[1])
    return 10.0 * np.log10(np.maximum((spec[:, mask] ** 2).sum(axis=1), 1e-12))


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audio", type=Path, default=root / "assets" / "bgm.m4a")
    parser.add_argument("--out", type=Path, default=root / "js" / "bgmClimax.js")
    parser.add_argument("--ffmpeg", default=None)
    parser.add_argument("--sr", type=int, default=SR)
    parser.add_argument("--window-start", type=float, default=50.0)
    parser.add_argument("--window-end", type=float, default=65.0)
    args = parser.parse_args()

    ffmpeg = find_ffmpeg(args.ffmpeg)
    if not ffmpeg:
        raise SystemExit(
            "ffmpeg was not found. Pass --ffmpeg, set FFMPEG, or install imageio-ffmpeg."
        )
    if not args.audio.is_file():
        raise SystemExit(f"Audio file not found: {args.audio}")

    mono = decode_with_ffmpeg(args.audio, ffmpeg, args.sr)
    duration = len(mono) / args.sr
    if duration <= args.window_end:
        raise SystemExit(
            f"Audio is only {duration:.2f}s; the climax window ends at {args.window_end:.2f}s."
        )

    n_frames = 1 + (len(mono) - WIN) // HOP
    idx = np.arange(WIN)[None, :] + HOP * np.arange(n_frames)[:, None]
    window = np.hanning(WIN)
    spec = np.abs(np.fft.rfft(mono[idx].astype(np.float64) * window, axis=1))
    freqs = np.fft.rfftfreq(WIN, 1.0 / args.sr)
    times = (np.arange(n_frames) * HOP + WIN / 2.0) / args.sr
    dt = HOP / args.sr

    sub_db = band_level_db(spec, freqs, SUB_BAND)
    full_db = band_level_db(spec, freqs, FULL_BAND)
    flux = np.maximum(np.diff(spec, axis=0), 0.0).sum(axis=1)
    flux = np.concatenate([[0.0], flux])

    sub_smooth = smooth(sub_db, round(SUB_SMOOTH_SEC / dt))
    full_smooth = smooth(full_db, round(FULL_SMOOTH_SEC / dt))
    lag = max(1, int(round(LOOKBACK_SEC / dt)))
    rise = np.zeros_like(sub_smooth)
    rise[lag:] = sub_smooth[lag:] - sub_smooth[:-lag]

    in_window = (times >= args.window_start) & (times <= args.window_end)
    if not in_window.any():
        raise SystemExit("No analysis frames inside the climax window.")
    rise_window = np.where(in_window, rise, -np.inf)
    i_rise = int(np.argmax(rise_window))
    if rise[i_rise] < SUB_RISE_MIN_DB:
        raise SystemExit(
            f"No clear sub-bass re-entry (max rise {rise[i_rise]:.1f} dB < {SUB_RISE_MIN_DB:.0f} dB) "
            f"inside {args.window_start:.1f}-{args.window_end:.1f}s."
        )

    # The sub-bass rise marks the body of the drop; the spectral-flux peak just
    # before / at it is the audible transient the visual bloom should hit.
    refine = (times >= times[i_rise] - REFINE_BEFORE_SEC) & (
        times <= times[i_rise] + REFINE_AFTER_SEC
    )
    i_onset = int(np.argmax(np.where(refine, flux, -np.inf)))
    onset = float(times[i_onset])

    peak_mask = (times >= onset) & (times <= onset + PEAK_SEARCH_SEC)
    i_peak = int(np.argmax(np.where(peak_mask, full_smooth, -np.inf)))
    peak = float(times[i_peak])

    onset_rounded = round(onset, 3)
    peak_rounded = round(peak, 3)
    source_name = (
        args.audio.resolve().relative_to(root).as_posix()
        if args.audio.resolve().is_relative_to(root)
        else args.audio.name
    )

    text = "\n".join(
        [
            "// AUTO-GENERATED by tools/analyze-bgm-climax.py - do not edit by hand.",
            f"// Source: {source_name}",
            f"// Detector: first-lap sub-bass re-entry inside {args.window_start:g}-{args.window_end:g}s",
            f"// ({SUB_SMOOTH_SEC:.2f}s smooth, {LOOKBACK_SEC:.2f}s rise, >= {SUB_RISE_MIN_DB:.0f} dB), then the",
            "// spectral-flux transient at its onset and the following full-band peak.",
            "// Used by js/beatSync.js + js/main.js as the preferred anchor for the",
            "// 2027 bloom (the moment the bold 2027 display is fully formed).",
            "",
            f"export const BGM_CLIMAX_TIMES = [",
            f"  {onset_rounded:.3f},",
            "];",
            "",
            "// Full-band energy peak that follows the primary climax drop (reference",
            "// for the Shaku-dama / closing hit; not used for snapping).",
            f"export const BGM_CLIMAX_PEAK_TIME = {peak_rounded:.3f};",
            "",
        ]
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(text, encoding="utf-8", newline="\n")

    print(f"source: {args.audio}")
    print(f"output: {args.out}")
    print(f"duration: {duration:.3f}s")
    print(f"climax search window: {args.window_start:.1f}-{args.window_end:.1f}s")
    print(
        f"climax drop: sub rise {rise[i_rise]:.1f} dB at {times[i_rise]:.3f}s "
        f"-> onset transient {onset_rounded:.3f}s"
    )
    print(f"following full-band peak: {peak_rounded:.3f}s")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
