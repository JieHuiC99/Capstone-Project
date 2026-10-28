"""Synthesise the 5 reference sentences with Piper as a TIMING proxy for ASR.

These clips are not learner speech: CER on them is only a native-like TTS
baseline, never a substitute for the developer's recordings (NFR-ACC-01).
Output: eval/results/raw/synthetic/s1..s5.wav (git-ignored).
"""

from common import RAW, REFERENCES
from spike_tts import piper_engine, save_wav

OUT = RAW / "synthetic"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    speak, rate = piper_engine()
    for clip_id, text in REFERENCES.items():
        save_wav(OUT / f"{clip_id}.wav", speak(text), rate)
        print("wrote", OUT / f"{clip_id}.wav")


if __name__ == "__main__":
    main()
