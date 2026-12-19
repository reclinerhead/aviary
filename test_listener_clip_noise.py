"""Machine noise in a visit clip (#857): listener/clip_noise.py."""

import os
import wave

import numpy as np

from listener import clip_noise as cn

SR = 48000


def yard(seconds=9.0, seed=0):
    """A quiet yard: low broadband hiss."""
    rng = np.random.default_rng(seed)
    return 0.003 * rng.standard_normal(int(seconds * SR))


def chirps(x, start=0.5, every=0.5, note=0.2, hz=4000.0, amp=0.2):
    """Short tonal notes, the shape of a song."""
    t = np.arange(int(note * SR)) / SR
    tone = amp * np.sin(2 * np.pi * hz * t) * np.hanning(t.size)
    s = start
    while s + note < x.size / SR:
        i = int(s * SR)
        x[i:i + tone.size] += tone
        s += every
    return x


def saw(x, start, seconds, amp=0.1, seed=1):
    """A sustained broadband burst: a blade's whine and rasp."""
    rng = np.random.default_rng(seed)
    i, n = int(start * SR), int(seconds * SR)
    t = np.arange(n) / SR
    buzz = sum(np.sin(2 * np.pi * 160 * k * t) / k for k in range(1, 60))
    x[i:i + n] += amp * (0.5 * buzz / np.max(np.abs(buzz))
                         + rng.standard_normal(n))
    return x


def test_a_song_in_a_quiet_yard_is_not_noise():
    assert cn.noise_seconds(chirps(yard()), SR) < 0.5


def test_two_seconds_of_saw_is_noise_and_measured():
    secs = cn.noise_seconds(saw(chirps(yard()), 6.8, 2.0), SR)
    assert cn.NOISE_MAX_S <= secs <= 2.1


def test_a_short_burst_stays_under_the_limit():
    # Woodpecker drumming and a goose honk are under a second.
    assert cn.noise_seconds(saw(chirps(yard()), 3.0, 0.8), SR) < cn.NOISE_MAX_S


def test_the_longest_run_counts_not_the_total():
    x = chirps(yard())
    for start in (1.0, 3.0, 5.0, 7.0):
        saw(x, start, 0.6, seed=int(start))
    assert cn.noise_seconds(x, SR) < cn.NOISE_MAX_S


def test_too_short_or_empty_is_zero():
    assert cn.noise_seconds(np.zeros(100), SR) == 0.0
    assert cn.noise_seconds(np.zeros(0), SR) == 0.0
    assert cn.noise_seconds(yard(), 0) == 0.0


def test_score_wav_reads_a_clip_and_fails_closed(tmp_path):
    path = str(tmp_path / "a.wav")
    pcm = (np.clip(saw(yard(), 2.0, 3.0), -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    assert cn.score_wav(path) >= cn.NOISE_MAX_S
    empty = str(tmp_path / "b.wav")
    open(empty, "wb").close()
    assert cn.score_wav(empty) is None
    assert cn.score_wav(os.path.join(str(tmp_path), "gone.wav")) is None
