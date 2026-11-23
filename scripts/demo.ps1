<#
.SYNOPSIS
  Start the prototype for a demonstration over Wi-Fi, without changing any firewall or
  security setting.

.DESCRIPTION
  - Django listens on 127.0.0.1 only (loopback: no firewall rule, no Windows prompt).
  - A tiny Node.js relay (scripts\api-relay.mjs) listens on Wi-Fi and forwards to Django;
    Node already has its own inbound rule from installation.
  - Expo (also Node) serves the app to Expo Go and shows the QR code.
  - The speech-recognition service (services\asr, Whisper base in WebAssembly, ADR-008) listens
    on 127.0.0.1 only; speech input is switched on when its model is present.
  - The object-detection service (services\vision, YOLOX-Nano in WebAssembly, ADR-016) listens on
    127.0.0.1 only; camera AR is switched on when its model is present. Run it on mains power:
    on battery the laptop detects about 8x more slowly.
  Uses only signed programs (python.org Python, Node, Ollama), so Windows Smart App
  Control cannot block it (ADR-006, ADR-008). The phone speaks replies.

  Run from the repository root (your RemoteSigned policy already allows local scripts):
      .\scripts\demo.ps1               prepare, then open the windows (speech, vision, API, relay, Expo + QR code)
      .\scripts\demo.ps1 -Prepare      only warm up Ollama and prepare the database and speech model
      .\scripts\demo.ps1 -NoVoice      as above, but with speech input off
      .\scripts\demo.ps1 -NoAR         as above, but with camera AR off
      .\scripts\demo.ps1 -Only api     run one part in the current window: asr, vision, api, relay or expo
  Close the windows (or press Ctrl-C) to stop.
#>
param(
  [switch]$Prepare,
  [switch]$NoVoice,
  [switch]$NoAR,
  [ValidateSet("", "asr", "vision", "api", "relay", "expo")][string]$Only = ""
)
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$py = Join-Path $env:USERPROFILE ".venvs\capstone-core\Scripts\python.exe"
$djangoPort = 8001
$relayPort = 8000
$asrPort = 8002
$asrDir = Join-Path $repo "services\asr"
$asrModel = Join-Path $env:USERPROFILE ".cache\capstone\sherpa-onnx-whisper-base\base-decoder.int8.onnx"
$voiceReady = (-not $NoVoice) -and (Test-Path $asrModel) -and (Test-Path (Join-Path $asrDir "node_modules"))
$visionPort = 8003
$visionDir = Join-Path $repo "services\vision"
$visionModel = Join-Path $env:USERPROFILE ".cache\capstone\vision\yolox_nano.onnx"
$arReady = (-not $NoAR) -and (Test-Path $visionModel) -and (Test-Path (Join-Path $visionDir "node_modules"))

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Warn($text) { Write-Host "  ! $text" -ForegroundColor Yellow }

$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
       Where-Object { $_.InterfaceAlias -match "Wi-?Fi" -and $_.PrefixOrigin -ne "WellKnown" } |
       Select-Object -First 1).IPAddress
if (-not $ip) { throw "No Wi-Fi IPv4 address found. Connect to Wi-Fi (or a phone hotspot)." }

# --- Single parts, run in the current window ----------------------------------------------
if ($Only -eq "asr") {
  Set-Location $asrDir
  Write-Host "Speech recognition on 127.0.0.1:$asrPort (localhost only). Ctrl-C to stop." -ForegroundColor Cyan
  node server.mjs $asrPort
  return
}
if ($Only -eq "vision") {
  Set-Location $visionDir
  Write-Host "Object detection on 127.0.0.1:$visionPort (localhost only). Ctrl-C to stop." -ForegroundColor Cyan
  node server.mjs $visionPort
  return
}
if ($Only -eq "api") {
  Set-Location (Join-Path $repo "backend")
  $env:DJANGO_ALLOWED_HOSTS = "localhost,127.0.0.1,$ip"
  if ($voiceReady) {
    $env:VOICE_ASR_ENABLED = "true"
    $env:VOICE_ASR_URL = "http://127.0.0.1:$asrPort"
    Write-Host "Speech input on (ASR service on 127.0.0.1:$asrPort)." -ForegroundColor Cyan
  } else {
    $env:VOICE_ASR_ENABLED = "false"
    Write-Host "Speech input off." -ForegroundColor Yellow
  }
  if ($arReady) {
    $env:VISION_AR_ENABLED = "true"
    $env:VISION_URL = "http://127.0.0.1:$visionPort"
    Write-Host "Camera AR on (vision service on 127.0.0.1:$visionPort)." -ForegroundColor Cyan
  } else {
    $env:VISION_AR_ENABLED = "false"
    Write-Host "Camera AR off." -ForegroundColor Yellow
  }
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
& $py manage.py seed_kana
& $py manage.py seed_scenarios
& $py manage.py seed_practice_sentences
& $py manage.py seed_ar_words   # camera AR "Around me" words (ADR-017); idempotent
& $py manage.py sac_check | Select-Object -Last 1
Pop-Location

if (-not $NoVoice) {
  Step "Preparing speech recognition (WebAssembly, no native code)"
  Push-Location $asrDir
  if (-not (Test-Path "node_modules")) { npm ci --ignore-scripts --no-audit --no-fund }
  node fetch-model.mjs   # ~160 MB once, to your user cache; checksums verified
  Pop-Location
  $voiceReady = (Test-Path $asrModel) -and (Test-Path (Join-Path $asrDir "node_modules"))
  if (-not $voiceReady) { Warn "Speech model not available: speech input stays off." }
}
if (-not $NoAR) {
  Step "Preparing camera AR object detection (WebAssembly, no native code)"
  Push-Location $visionDir
  if (-not (Test-Path "node_modules")) { npm ci --ignore-scripts --no-audit --no-fund }
  node fetch-model.mjs yolox-nano clip   # 3.7 MB + CLIP 607 MB once, to your user cache; checksums verified
  node build-concepts.mjs                # What's this? word embeddings (ADR-017); quick when unchanged
  Pop-Location
  $arReady = (Test-Path $visionModel) -and (Test-Path (Join-Path $visionDir "node_modules"))
  if (-not $arReady) { Warn "Detector model not available: camera AR stays off." }
  if ((Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue).BatteryStatus -eq 1) {
    Warn "The laptop is on battery: object detection will be much slower. Plug in for the demo."
  }
}
if ($Prepare) { return }

# --- Refuse to start next to an earlier run ------------------------------------------------
# A second Django can share port 8001 with an old one on Windows, and the old one (started
# with an earlier Wi-Fi address in ALLOWED_HOSTS) then answers the phone with 400 DisallowedHost
# (seen 23 Nov). The app shows "could not reach the learning server".
$busy = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalPort -in @($relayPort, $djangoPort, $asrPort, $visionPort) } |
  ForEach-Object { "port $($_.LocalPort): $((Get-Process -Id $_.OwningProcess).ProcessName) (pid $($_.OwningProcess))" } |
  Sort-Object -Unique
if ($busy) {
  Warn "An earlier demo is still running:"
  $busy | ForEach-Object { Write-Host "    $_" -ForegroundColor Yellow }
  throw "Close the old demo windows (or stop those processes), then run this script again."
}

# --- Start the three parts in their own windows --------------------------------------------
$self = Join-Path $repo "scripts\demo.ps1"
$parts = @("api", "relay", "expo")
if ($arReady) { $parts = @("vision") + $parts }
if ($voiceReady) { $parts = @("asr") + $parts }
$extra = @()
if ($NoVoice) { $extra += "-NoVoice" }
if ($NoAR) { $extra += "-NoAR" }
foreach ($part in $parts) {
  Step "Starting '$part' in a new window"
  Start-Process powershell -ArgumentList (@("-NoExit", "-File", $self, "-Only", $part) + $extra)
  if ($part -in @("asr", "vision")) { Start-Sleep -Seconds 3 }   # let the model load first
}

Start-Sleep -Seconds 12
try {
  $health = Invoke-RestMethod -Uri "http://${ip}:$relayPort/api/health/" -TimeoutSec 10
  Write-Host "`nAPI via relay: $($health.status). On the phone's browser, http://${ip}:$relayPort/api/health/ should say ok." -ForegroundColor Green
} catch { Warn "API not answering yet; check the API and relay windows." }

# Read-only check: only Node should be reachable from the network.
$exposed = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalAddress -notin @("127.0.0.1", "::1") -and $_.LocalPort -in @($relayPort, $djangoPort, $asrPort, $visionPort, 8081, 11434) } |
  ForEach-Object { (Get-Process -Id $_.OwningProcess).ProcessName } | Sort-Object -Unique
if ($exposed | Where-Object { $_ -ne "node" }) { Warn "Non-Node programs listening on the network: $($exposed -join ', ')" }
Write-Host "Demo account history (once, after signing up on the phone):  & '$py' backend\manage.py seed_demo --latest"
