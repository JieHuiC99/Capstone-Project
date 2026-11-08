"""Load the voice engines and run one synthesise -> recognise round trip.

Doubles as a warm-up before a demo or UAT session (cold model loads take
seconds; ADR-003). Usage: python manage.py voice_check ["text to speak"]
"""

import io
import wave

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from voice import engines, kana


class Command(BaseCommand):
    help = "Load ASR/TTS/decoder and run a synthesise-then-recognise round trip with timings."

    def add_arguments(self, parser):
        parser.add_argument("text", nargs="?", default="私は毎日学校に行きます。")

    def handle(self, *args, text, **options):
        for label, engine in [
            ("Decoder", settings.VOICE_DECODER),
            ("ASR", settings.VOICE_ASR),
            ("TTS", settings.VOICE_TTS),
        ]:
            self.stdout.write(f"{label}: {engine}")
        try:
            spoken = engines.synthesize(text)
            decoded = engines.decode_upload(spoken.value)
            heard = engines.transcribe(decoded.value)
        except engines.VoiceUnavailable as exc:
            raise CommandError(
                f"{exc}. Install the voice dependencies: see backend/requirements-voice.in"
            ) from exc
        with wave.open(io.BytesIO(spoken.value)) as f:
            seconds = f.getnframes() / f.getframerate()
        self.stdout.write(f"Spoke:  {text} ({seconds:.2f} s audio, TTS {spoken.ms} ms)")
        self.stdout.write(f"Heard:  {heard.value} (decode {decoded.ms} ms, ASR {heard.ms} ms)")
        self.stdout.write(f"Kana CER: {kana.kana_cer(text, heard.value):.3f}")
