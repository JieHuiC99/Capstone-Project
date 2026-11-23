"""List the native code this server loads, and whether Windows trusts it (ADR-006).

Windows Smart App Control (SAC) blocks native libraries without a valid code
signature or established reputation, and its verdicts change over time. The core
API is designed to load only the signed python.org interpreter and its own
standard-library modules. This command loads every app and the request-handling
code paths, then lists each native module (.pyd/.dll) Python has imported with its
Authenticode status, so a demo machine can be checked in seconds.

If the local ASR service (services/asr, ADR-008) or vision service (services/vision,
ADR-016) is listening on VOICE_ASR_URL's or VISION_URL's port, the modules loaded by
that process are checked too.

Usage: python manage.py sac_check   (exit code 1 if an unsigned native module is loaded)
"""

import importlib
import json
import subprocess
import sys
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

# Modules the core request paths import (views, auth, tokeniser, scheduler, roleplay).
CORE_IMPORTS = [
    "accounts.authentication",
    "accounts.views",
    "learning.views",
    "dialogue.views",
    "dialogue.grammar",
    "dialogue.words",
    "dialogue.roleplay",
    "voice.views",
    "voice.kana",
    "voice.engines",
    "cert.views",
    "dashboard.views",
    "core.japanese",
]


def loaded_native_files() -> list[Path]:
    files = {Path(sys.executable).resolve()}
    for module in list(sys.modules.values()):
        path = getattr(module, "__file__", None) or ""
        if path.lower().endswith((".pyd", ".dll")):
            files.add(Path(path).resolve())
    return sorted(files)


def signatures(files: list[Path]) -> dict[str, str]:
    """Authenticode status per file via PowerShell (Windows only)."""
    if sys.platform != "win32" or not files:
        return {str(f): "n/a" for f in files}
    paths = ",".join(f"'{str(f)}'" for f in files)
    script = (
        f"@({paths}) | ForEach-Object {{ $s = Get-AuthenticodeSignature $_; "
        "[pscustomobject]@{p=$_; s=[string]$s.Status} } | ConvertTo-Json -Compress"
    )
    result = subprocess.run(
        ["powershell", "-NoProfile", "-Command", script],
        capture_output=True, text=True, timeout=120, check=False,
    )  # fmt: skip
    data = json.loads(result.stdout or "[]")
    rows = data if isinstance(data, list) else [data]
    return {row["p"]: row["s"] for row in rows}


def service_files(url: str) -> list[Path]:
    """Modules loaded by the process listening on a local service's port (Windows only)."""
    from urllib.parse import urlparse

    port = urlparse(url).port
    if sys.platform != "win32" or not port:
        return []
    script = (
        f"$c = Get-NetTCPConnection -State Listen -LocalPort {int(port)}"
        " -ErrorAction SilentlyContinue"
        " | Select-Object -First 1; if ($c) { (Get-Process -Id $c.OwningProcess).Modules"
        " | ForEach-Object { $_.FileName } | ConvertTo-Json -Compress }"
    )
    result = subprocess.run(
        ["powershell", "-NoProfile", "-Command", script],
        capture_output=True, text=True, timeout=60, check=False,
    )  # fmt: skip
    data = json.loads(result.stdout or "[]")
    return sorted({Path(p) for p in (data if isinstance(data, list) else [data])})


class Command(BaseCommand):
    help = "List native modules loaded by the core API and their code-signing status."

    def handle(self, *args, **options):
        for name in CORE_IMPORTS:
            importlib.import_module(name)
        from core import japanese

        japanese.tokenize("私は学校に行きます。")  # exercise the tokeniser end to end

        from django.conf import settings

        files = loaded_native_files()
        unsigned = self.report(files)
        local_services = [
            ("ASR", settings.VOICE_ASR_URL, "speech input off or not started"),
            ("Vision", settings.VISION_URL, "camera AR off or not started"),
        ]
        for name, url, reason in local_services:
            service = service_files(url)
            if service:
                self.stdout.write(f"{name} service process ({len(service)} module(s)):")
                unsigned += self.report(service)
                files += service
            else:
                self.stdout.write(f"{name} service not running ({reason}).")
        if unsigned:
            raise CommandError(f"{len(unsigned)} native module(s) without a valid signature.")
        self.stdout.write(
            self.style.SUCCESS(f"OK: {len(files)} native file(s), all with a valid signature.")
        )

    def report(self, files: list[Path]) -> list[Path]:
        status = signatures(files)
        unsigned = []
        for path in files:
            state = status.get(str(path), "unknown")
            self.stdout.write(f"{state:>10}  {path}")
            if state not in ("Valid", "n/a"):
                unsigned.append(path)
        return unsigned
