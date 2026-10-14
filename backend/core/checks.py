from django.conf import settings
from django.core.checks import Warning, register


@register()
def supabase_settings_check(app_configs, **kwargs):
    if not settings.SUPABASE_URL:
        return [
            Warning(
                "SUPABASE_URL is not set, so every API access token will be rejected.",
                hint="Set SUPABASE_URL in backend/.env (see .env.example).",
                id="core.W001",
            )
        ]
    return []
