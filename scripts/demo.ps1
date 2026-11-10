<#
.SYNOPSIS
  Start the prototype for a demonstration over Wi-Fi, without changing any firewall or
  security setting.

.DESCRIPTION
  - Django listens on 127.0.0.1 only (loopback: no firewall rule, no Windows prompt).
  - A tiny Node.js relay (scripts\api-relay.mjs) listens on Wi-Fi and forwards to Django;
    Node already has its own inbound rule from installation.
  - Expo (also Node) serves the app to Expo Go and shows the QR code.
  Uses only signed programs (python.org Python, Node, Ollama), so Windows Smart App
  Control cannot block it (ADR-006). Speech input stays off; the phone speaks replies.

  Run from the repository root (your RemoteSigned policy already allows local scripts):
      .\scripts\demo.ps1               prepare, then open three windows (API, relay, Expo + QR code)
      .\scripts\demo.ps1 -Prepare      only warm up Ollama and prepare the database
      .\scripts\demo.ps1 -Only api     run one part in the current window: api, relay or expo
  Close the windows (or press Ctrl-C) to stop.
#>
param(
  [switch]$Prepare,
  [ValidateSet("", "api", "relay", "expo")][string]$Only = ""
)
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$py = Join-Path $env:USERPROFILE ".venvs\capstone-core\Scripts\python.exe"
$djangoPort = 8001
$relayPort = 8000

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Warn($text) { Write-Host "  ! $text" -ForegroundColor Yellow }

$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
       Where-Object { $_.InterfaceAlias -match "Wi-?Fi" -and $_.PrefixOrigin -ne "WellKnown" } |
       Select-Object -First 1).IPAddress
if (-not $ip) { throw "No Wi-Fi IPv4 address found. Connect to Wi-Fi (or a phone hotspot)." }

# --- Single parts, run in the current window ----------------------------------------------
if ($Only -eq "api") {
  Set-Location (Join-Path $repo "backend")
  $env:DJANGO_ALLOWED_HOSTS = "localhost,127.0.0.1,$ip"
  Write-Host "API on 127.0.0.1:$djangoPort (localhost only). Ctrl-C to stop." -ForegroundColor Cyan
  & $py manage.py runserver "127.0.0.1:$djangoPort" --noreload
  return
}
if ($Only -eq "relay") {
  Set-Location $repo
  Write-Host "Relay: phone -> ${ip}:$relayPort -> 127.0.0.1:$djangoPort. Ctrl-C to stop." -ForegroundColor Cyan
  node scripts\api-relay.mjs $relayPort $djangoPort
  return
}
if ($Only -eq "expo") {
  Set-Location (Join-Path $repo "mobile")
  $env:EXPO_PUBLIC_API_BASE_URL = "http://${ip}:$relayPort"
  Write-Host "Expo for Expo Go (API via http://${ip}:$relayPort). Scan the QR code below." -ForegroundColor Cyan
  npx expo start --lan
  return
}

# --- Preparation --------------------------------------------------------------------------
Step "Checking the signed Python environment"
if (-not (Test-Path $py)) { throw "Missing $py. See README > Backend setup." }
if ((Get-AuthenticodeSignature $py).Status -ne "Valid") { Warn "python.exe is not signed as expected." }
if (-not (Test-Path (Join-Path $repo "backend\.env"))) { throw "Missing backend\.env (copy backend\.env.example)." }
Write-Host "  Laptop Wi-Fi address: $ip"

Step "Warming up the conversation model (Ollama, localhost only)"
try {
  $body = @{ model = "qwen2.5:1.5b"; prompt = ""; keep_alive = "60m" } | ConvertTo-Json
  Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/generate" -Method Post -Body $body -ContentType "application/json" -TimeoutSec 180 | Out-Null
  Write-Host "  qwen2.5:1.5b loaded and kept in memory for 60 minutes"
} catch { Warn "Ollama did not answer: start the Ollama app, then run this script again." }

Step "Preparing the database and content"
Push-Location (Join-Path $repo "backend")
$env:DJANGO_ALLOWED_HOSTS = "localhost,127.0.0.1,$ip"
& $py manage.py migrate -v0
& $py manage.py seed_n5
& $py manage.py seed_scenarios
& $py manage.py seed_practice_sentences
& $py manage.py sac_check | Select-Object -Last 1
Pop-Location
if ($Prepare) { return }

# --- Start the three parts in their own windows --------------------------------------------
$self = Join-Path $repo "scripts\demo.ps1"
foreach ($part in @("api", "relay", "expo")) {
  Step "Starting '$part' in a new window"
  Start-Process powershell -ArgumentList "-NoExit", "-File", $self, "-Only", $part
}

Start-Sleep -Seconds 12
try {
  $health = Invoke-RestMethod -Uri "http://${ip}:$relayPort/api/health/" -TimeoutSec 10
  Write-Host "`nAPI via relay: $($health.status). On the phone's browser, http://${ip}:$relayPort/api/health/ should say ok." -ForegroundColor Green
} catch { Warn "API not answering yet; check the API and relay windows." }

# Read-only check: only Node should be reachable from the network.
$exposed = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalAddress -notin @("127.0.0.1", "::1") -and $_.LocalPort -in @($relayPort, $djangoPort, 8081, 11434) } |
  ForEach-Object { (Get-Process -Id $_.OwningProcess).ProcessName } | Sort-Object -Unique
if ($exposed | Where-Object { $_ -ne "node" }) { Warn "Non-Node programs listening on the network: $($exposed -join ', ')" }
Write-Host "Demo account history (once, after signing up on the phone):  & '$py' backend\manage.py seed_demo --latest"
