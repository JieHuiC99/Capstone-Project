<#
.SYNOPSIS
  Start the prototype for a demonstration: Ollama model warm-up, Django API on the LAN,
  and Expo for Expo Go on the phone.

.DESCRIPTION
  Uses only signed programs (python.org Python, Node, Ollama), so Windows Smart App
  Control cannot block it (ADR-006). Speech input stays off; the phone speaks replies.
  Run from the repository root in a normal (non-admin) PowerShell:
      powershell -ExecutionPolicy Bypass -File scripts\demo.ps1
  Stop everything by closing the two windows it opens.
#>
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$py = Join-Path $env:USERPROFILE ".venvs\capstone-core\Scripts\python.exe"

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Warn($text) { Write-Host "  ! $text" -ForegroundColor Yellow }

Step "Checking the signed Python environment"
if (-not (Test-Path $py)) { throw "Missing $py. See README > Backend setup." }
if ((Get-AuthenticodeSignature $py).Status -ne "Valid") { Warn "python.exe is not signed as expected." }
if (-not (Test-Path (Join-Path $repo "backend\.env"))) { throw "Missing backend\.env (copy backend\.env.example)." }

Step "Finding this laptop's Wi-Fi address"
$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
       Where-Object { $_.InterfaceAlias -match "Wi-?Fi" -and $_.PrefixOrigin -ne "WellKnown" } |
       Select-Object -First 1).IPAddress
if (-not $ip) { throw "No Wi-Fi IPv4 address found. Connect to Wi-Fi (or a phone hotspot)." }
Write-Host "  Laptop address: $ip"

if (-not (Get-NetFirewallRule -DisplayName "Capstone Django dev (8000)" -ErrorAction SilentlyContinue)) {
  Warn "No firewall rule for port 8000: the phone cannot reach the API. Run once in an ADMIN PowerShell:"
  Warn 'New-NetFirewallRule -DisplayName "Capstone Django dev (8000)" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000 -Profile Private'
}

Step "Warming up the conversation model (Ollama)"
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

Step "Starting the API on http://${ip}:8000 (new window)"
$api = "Set-Location '$repo\backend'; `$env:DJANGO_ALLOWED_HOSTS='localhost,127.0.0.1,$ip'; & '$py' manage.py runserver 0.0.0.0:8000 --noreload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $api

Step "Starting Expo for Expo Go (new window; scan the QR code with Expo Go)"
$expo = "Set-Location '$repo\mobile'; `$env:EXPO_PUBLIC_API_BASE_URL='http://${ip}:8000'; npx expo start --lan"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $expo

Start-Sleep -Seconds 6
try {
  $health = Invoke-RestMethod -Uri "http://${ip}:8000/api/health/" -TimeoutSec 10
  Write-Host "`nAPI health: $($health.status). On the phone's browser, http://${ip}:8000/api/health/ should say ok." -ForegroundColor Green
} catch { Warn "API not answering yet; check the API window for errors." }
Write-Host "Demo account history (once, after signing up on the phone):  $py backend\manage.py seed_demo --latest"
