# =============================================================================
# aviary -- listener/clip_noise.py
#
# Machine noise in a visit clip (issue #857): how long the clip's longest
# stretch of sustained broadband sound lasts, in seconds. A table saw, a
# chop saw or a grinder across the street fills most of the songbird band
# at once and holds it for seconds; a bird does not. The species showcase
# (listener/clip_showcase.py) keeps clips over NOISE_MAX_S out of the pool,
# so a saw can't become a species' best recording.
#
# Why this is needed and vocal_fill does not cover it: vocal_fill counts the
# frames with bird-band energy above the floor, and a saw is bird-band
# energy. The Tufted Titmouse champion on orchid (2026-12) won BECAUSE of
# the two seconds of saw at its end (fill 0.48 against 0.30 for the next
# call).
#
# THE METRIC (pure, numpy only):
#   1. Short-time spectrum, 2048-point frames every 25 ms.
#   2. Keep the songbird band (1.5-8 kHz, vocal_fill's band).
#   3. Each bin's quiet level is its own 20th percentile over the clip.
#   4. A frame is "wide" when at least half of the band's bins stand
#      10 dB above their quiet level at once.
#   5. noise_s = the longest unbroken run of wide frames, in seconds.
#
# Measured on orchid (2026-12-19, 699 clips: every showcase slot plus 500
# random visits from the last 35 days): at 1.5 s, 18 clips (2.6 %) fire.
# Most are the saw's comb (Tufted Titmouse, Dark-eyed Junco, Rusty
# Blackbird, Cedar Waxwing, Downy and Red-bellied Woodpecker) or a truck;
# a few are real long calls (a Canada Goose chorus, a kingfisher rattle).
# Woodpecker drumming (under a second), honks and scolds stay under it.
# The showcase only drops a noisy clip when the species has clean ones, so
# a bird whose own call is a long rattle still has a showcase.
# =============================================================================

from __future__ import annotations

import wave

import numpy as np

from listener import clip_enhance as ce

BAND_LO_HZ = 1500.0
BAND_HI_HZ = 8000.0
NFFT = 2048
HOP_S = 0.025
QUIET_PERCENTILE = 20
LIFT_DB = 10.0
WIDE_FRACTION = 0.5

# A clip whose longest wide run reaches this is machine noise for the
# showcase. See the header for the measurement behind it.
NOISE_MAX_S = 1.5


def wide_frames(samples, sr):
    """Per-frame booleans: does the frame fill the songbird band at once.
    Empty when the clip is shorter than one frame."""
    x = np.asarray(samples, dtype=np.float64)
    hop = max(1, int(round(HOP_S * sr)))
    if x.size < NFFT or sr <= 0:
        return np.zeros(0, dtype=bool)
    n = 1 + (x.size - NFFT) // hop
    idx = np.arange(NFFT)[None, :] + hop * np.arange(n)[:, None]
    frames = x[idx] * np.hanning(NFFT)
    freqs = np.fft.rfftfreq(NFFT, 1.0 / sr)
    band = (freqs >= BAND_LO_HZ) & (freqs <= BAND_HI_HZ)
    if not band.any():
        return np.zeros(n, dtype=bool)
    db = 20.0 * np.log10(np.abs(np.fft.rfft(frames, axis=1)[:, band]) + 1e-9)
    quiet = np.percentile(db, QUIET_PERCENTILE, axis=0)
    return ((db - quiet) > LIFT_DB).mean(axis=1) >= WIDE_FRACTION


def longest_run(flags):
    best = cur = 0
    for f in flags:
        cur = cur + 1 if f else 0
        if cur > best:
            best = cur
    return best


def noise_seconds(samples, sr):
    """The clip's longest stretch of sustained broadband sound, seconds."""
    if sr <= 0:
        return 0.0
    hop = max(1, int(round(HOP_S * sr)))
    return longest_run(wide_frames(samples, sr)) * hop / sr


def score_wav(path):
    """noise_seconds of a clip on disk, or None when it can't be read."""
    try:
        samples, sr = ce.read_wav(path)
    except (OSError, ValueError, EOFError, wave.Error):
        return None
    return noise_seconds(samples, sr)
