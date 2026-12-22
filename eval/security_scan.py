"""Secrets check for NFR-SEC-02: no secrets in the repository or the app bundle.

1. Scans every commit in the git history (``git log -p --all``) for secret
   patterns: Supabase secret keys, service-role JWTs, database URLs with a
   real password, private keys, and non-empty secret assignments.
2. Checks that mobile/.env (bundled into the app) contains only EXPO_PUBLIC_
   variables and no secret-looking values.
3. Optionally scans an exported app bundle (``npx expo export``) for the same
   patterns: ``python eval/security_scan.py --bundle <export dir>``.

Matches are reported by commit and pattern only, never by printing the secret.
Exit code 1 if anything is found.
Output: eval/results/security_scan.csv
"""

import argparse
import base64
import csv
import datetime as dt
import json
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
RESULTS = REPO / "eval" / "results"
PLACEHOLDER = re.compile(
    r"<[^>]+>|change-me|test-only|test_only|insecure|example|not-real|x{6,}"
    r"|postgres:postgres@localhost|//user:password@",  # CI's disposable DB; docs placeholder
    re.I,
)
# A value that is a code identifier (e.g. HS256_SECRET in tests), not a literal secret.
IDENTIFIER = re.compile(r"^[A-Z][A-Z0-9_]*$|^settings\.|^env\(|^os\.environ")
PATTERNS = {
    # The lookbehind avoids matches across strings packed together in Hermes bytecode.
    "supabase secret key": re.compile(r"(?<![A-Za-z0-9])sb_secret_[A-Za-z0-9_\-]{12,}"),
    "database URL with password": re.compile(r"postgres(?:ql)?://[^:\s/]+:([^@\s]+)@"),
    "private key": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    # Same line only: a blank template entry must not take the next line as its value.
    "secret assignment": re.compile(
        r"(?:SUPABASE_SECRET_KEY|SUPABASE_JWT_SECRET|DJANGO_SECRET_KEY|SERVICE_ROLE_KEY)[ \t]*=[ \t]*['\"]?([^\s'\"#]{12,})"
    ),
    "jwt": re.compile(r"eyJ[A-Za-z0-9_\-]{10,}\.(eyJ[A-Za-z0-9_\-]{10,})\.[A-Za-z0-9_\-]{10,}"),
}


def is_real(name: str, match: re.Match) -> bool:
    text = match.group(0)
    if PLACEHOLDER.search(text):
        return False
    if name == "jwt":
        try:
            payload = match.group(1) + "=" * (-len(match.group(1)) % 4)
            claims = json.loads(base64.urlsafe_b64decode(payload))
        except ValueError:
            return False
        return claims.get("role") == "service_role"  # anon/publishable JWTs are public
    if name == "secret assignment":
        value = match.group(1)
        return not (PLACEHOLDER.search(value) or IDENTIFIER.search(value))
    if name == "database URL with password":
        password = match.group(1)
        # "postgres"/"password" are the CI service's and the docs' throwaway defaults.
        return not (PLACEHOLDER.search(password) or password in ("postgres", "password"))
    return True


def scan_text(text: str, where: str) -> list[dict]:
    findings = []
    for name, pattern in PATTERNS.items():
        for match in pattern.finditer(text):
            if is_real(name, match):
                findings.append({"where": where, "pattern": name})
    return findings


def scan_history() -> list[dict]:
    log = subprocess.run(
        ["git", "log", "-p", "--all", "--format=@@COMMIT %h"],
        cwd=REPO, capture_output=True, text=True, encoding="utf-8", errors="replace", check=True,
    ).stdout  # fmt: skip
    findings, commit = [], "?"
    for chunk in log.split("@@COMMIT ")[1:]:
        commit, _, body = chunk.partition("\n")
        added = "\n".join(line for line in body.splitlines() if line.startswith("+"))
        findings += scan_text(added, f"commit {commit.strip()}")
    return findings


def scan_mobile_env() -> list[dict]:
    path = REPO / "mobile" / ".env"
    if not path.exists():
        return []
    findings = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key = line.split("=", 1)[0].strip()
            if not key.startswith("EXPO_PUBLIC_"):
                findings.append({"where": "mobile/.env", "pattern": f"non-public variable {key}"})
    findings += scan_text(path.read_text(encoding="utf-8"), "mobile/.env")
    return findings


def scan_bundle(directory: Path) -> list[dict]:
    findings = []
    for path in directory.rglob("*"):
        if path.is_file() and path.suffix in (".js", ".hbc", ".json", ".map"):
            text = path.read_bytes().decode("utf-8", errors="ignore")
            findings += scan_text(text, f"bundle {path.name}")
    return findings


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--bundle", type=Path, help="an `npx expo export` output directory")
    args = parser.parse_args()
    findings = scan_history() + scan_mobile_env()
    checked = ["git history (all commits)", "mobile/.env"]
    if args.bundle:
        findings += scan_bundle(args.bundle)
        checked.append(f"bundle {args.bundle.name}")
    commits = subprocess.run(
        ["git", "rev-list", "--all", "--count"], cwd=REPO, capture_output=True, text=True, check=True
    ).stdout.strip()
    row = {
        "date": dt.date.today().isoformat(),
        "checked": "; ".join(checked),
        "commits_scanned": commits,
        "findings": len(findings),
        "details": "; ".join(f"{f['where']}: {f['pattern']}" for f in findings) or "none",
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    with (RESULTS / "security_scan.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(row))
        writer.writeheader()
        writer.writerow(row)
    print(f"Scanned {commits} commits and {', '.join(checked[1:])}: {len(findings)} finding(s).")
    for finding in findings:
        print(f"  {finding['where']}: {finding['pattern']}")
    sys.exit(1 if findings else 0)


if __name__ == "__main__":
    main()
