"""Per-learner limit on turns that call the language or speech model (NFR-SEC-01, L-65).

The hosted demo shares one free Groq quota; without a limit one account could use it up and
stop the demo for everyone. The rate comes from TURN_RATE (e.g. "30/min").
"""

from django.conf import settings
from rest_framework.throttling import SimpleRateThrottle


class TurnRateThrottle(SimpleRateThrottle):
    scope = "turns"

    def get_rate(self):
        return settings.TURN_RATE

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": request.user.id}
