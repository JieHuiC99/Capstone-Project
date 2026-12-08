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
  - The live-room realtime service (services\realtime, ADR-020) listens on 127.0.0.1 only; the
    relay forwards /live/ws to it. Live rooms are switched on when it is installed.
  Uses only signed programs (python.org Python, Node, Ollama), so Windows Smart App
  Control cannot block it (ADR-006, ADR-008). The phone speaks replies.

  Run from the repository root (your RemoteSigned policy already allows local scripts):
      .\scripts\demo.ps1               prepare, then open the windows (speech, vision, API, relay, Expo + QR code)
      .\scripts\demo.ps1 -Prepare      only warm up Ollama and prepare the database and speech model
      .\scripts\demo.ps1 -NoVoice      as above, but with speech input off
      .\scripts\demo.ps1 -NoAR         as above, but with camera AR off
      .\scripts\demo.ps1 -Only api     run one part in the current window: asr, vision, api, realtime, relay, expo or ollama
      .\scripts\demo.ps1 -Profile core start only what a demo needs (RAM budget, ADR-018):
          core   API, relay, Expo, Ollama, speech       (chat, voice, flashcards, roleplay)
          ar     core + camera AR vision service
          live   core + live-room realtime service + the laptop's web page (127.0.0.1:8085)
          world  core (the 3D town runs on the phone)
        Without -Profile everything that is installed starts, as before.
      .\scripts\demo.ps1 -Tunnel        also give the demo a public HTTPS link for evaluators
        (Cloudflare quick tunnel, ADR-022): the relay serves the web app, API and live rooms on one
        port, and cloudflared connects OUT to Cloudflare, so no firewall or router change. The link
        is printed (and copied) at the end and changes on every start. Combine with -Profile.
  Before starting it shows free RAM and warns (never blocks) when it is low; see
  docs/demo/checklist.md. If Ollama is not already running it is started here with RAM-saving
  settings for that process only (no system-wide change).
  Close the windows (or press Ctrl-C) to stop.
#>
param(
  [switch]$Prepare,
  [switch]$NoVoice,
  [switch]$NoAR,
  [ValidateSet("", "core", "ar", "live", "world")][string]$Profile = "",
  [switch]$Tunnel,
  [ValidateSet("", "asr", "vision", "api", "realtime", "relay", "web", "expo", "ollama", "tunnel")][string]$Only = ""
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
# Camera AR is future work since 7 Dec (supervisor: not accurate enough to defend); only an explicit
# "-Profile ar" starts the vision service.
if ($Profile -ne "ar") { $NoAR = $true }
$numCtx = 2048        # same context as Django's DIALOGUE_NUM_CTX, so Ollama never reloads
$keepAlive = "30m"    # same as DIALOGUE_KEEP_ALIVE: warm during a session, freed afterwards
$arReady = (-not $NoAR) -and (Test-Path $visionModel) -and (Test-Path (Join-Path $visionDir "node_modules"))
$realtimePort = 8004
$realtimeDir = Join-Path $repo "services\realtime"
# Live rooms (ADR-020, a must-have since 7 Dec): every profile except "core" starts the realtime service.
$liveReady = ($Profile -ne "core") -and (Test-Path (Join-Path $realtimeDir "node_modules"))
# The laptop side of a live room: the app's static web export, served on 127.0.0.1 only.
$webPort = 8085
$webDist = Join-Path $repo "mobile\dist"
$webOn = ($Profile -eq "live") -and $liveReady
# Tunnel mode (ADR-022): one web export that calls whatever address it was opened on.
$webApi = if ($Tunnel) { "same-origin" } else { "http://127.0.0.1:$relayPort" }
$tunnelLog = Join-Path $env:TEMP "lotl-tunnel.log"
$cloudflaredCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
$cloudflared = if ($cloudflaredCmd) { $cloudflaredCmd.Source } else { Join-Path $env:LOCALAPPDATA "Programs\cloudflared\cloudflared.exe" }

$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
$ollamaExe = if ($ollamaCmd) { $ollamaCmd.Source } else { Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe" }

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
if ($Only -eq "ollama") {
  # RAM-saving settings for this Ollama process only (ADR-018); nothing is set system-wide.
  $env:OLLAMA_HOST = "127.0.0.1:11434"    # localhost only, as before
  $env:OLLAMA_NUM_PARALLEL = "1"          # one request at a time (inference is serialised, ADR-005)
  $env:OLLAMA_MAX_LOADED_MODELS = "1"     # never two models in RAM
  $env:OLLAMA_FLASH_ATTENTION = "1"
  $env:OLLAMA_KV_CACHE_TYPE = "q8_0"      # half-size KV cache; reply check 10/10 (eval/results/ollama_options.csv)
  Write-Host "Ollama on 127.0.0.1:11434 (localhost only) with RAM-saving settings. Ctrl-C to stop." -ForegroundColor Cyan
  & $ollamaExe serve
  return
}
if ($Only -eq "api") {
  Set-Location (Join-Path $repo "backend")
  $env:DJANGO_ALLOWED_HOSTS = "localhost,127.0.0.1,$ip"
  $env:DIALOGUE_NUM_CTX = "$numCtx"
  $env:DIALOGUE_KEEP_ALIVE = $keepAlive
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
  if ($Tunnel) {
    # Requests arrive through Cloudflare as https://<random>.trycloudflare.com (ADR-022).
    $env:DJANGO_ALLOWED_HOSTS += ",.trycloudflare.com"
    $env:DJANGO_CSRF_TRUSTED_ORIGINS = "https://*.trycloudflare.com"
    $env:DJANGO_BEHIND_TLS_PROXY = "true"
    Write-Host "Tunnel mode: also accepting *.trycloudflare.com over HTTPS." -ForegroundColor Cyan
  }
  if ($liveReady) {
    $env:LIVE_ROOMS_ENABLED = "true"
    # The laptop's web page calls the API from another origin (CORS, development only).
    $env:CORS_ALLOWED_ORIGINS = "http://localhost:8081,http://127.0.0.1:$webPort"
    Write-Host "Live rooms on (realtime service on 127.0.0.1:$realtimePort)." -ForegroundColor Cyan
  } else {
    $env:LIVE_ROOMS_ENABLED = "false"
  }
  Write-Host "API on 127.0.0.1:$djangoPort (localhost only). Ctrl-C to stop." -ForegroundColor Cyan
  & $py manage.py runserver "127.0.0.1:$djangoPort" --noreload
  return
}
if ($Only -eq "realtime") {
  Set-Location $realtimeDir
  Write-Host "Live rooms realtime on 127.0.0.1:$realtimePort (localhost only). Ctrl-C to stop." -ForegroundColor Cyan
  node main.mjs $realtimePort $djangoPort
  return
}
if ($Only -eq "web") {
  Set-Location $repo
  Write-Host "Lotl web for the laptop on http://127.0.0.1:$webPort (localhost only). Ctrl-C to stop." -ForegroundColor Cyan
  node scripts\serve-web.mjs $webPort $webDist
  return
}
if ($Only -eq "relay") {
  Set-Location $repo
  if ($Tunnel) {
    # One origin for the tunnel: /api -> Django, /live/ws -> realtime, everything else -> web app.
    $env:RELAY_WEB_ROOT = $webDist
    Write-Host "Relay also serves the web app ($webDist) for the tunnel." -ForegroundColor Cyan
  }
  if ($liveReady) {
    Write-Host "Relay: phone -> ${ip}:$relayPort -> 127.0.0.1:$djangoPort; /live/ws -> 127.0.0.1:$realtimePort. Ctrl-C to stop." -ForegroundColor Cyan
    node scripts\api-relay.mjs $relayPort $djangoPort $realtimePort
  } else {
    Write-Host "Relay: phone -> ${ip}:$relayPort -> 127.0.0.1:$djangoPort. Ctrl-C to stop." -ForegroundColor Cyan
    node scripts\api-relay.mjs $relayPort $djangoPort
  }
  return
}
if ($Only -eq "tunnel") {
  Set-Location $repo
  Write-Host "Cloudflare quick tunnel -> http://127.0.0.1:$relayPort (outgoing connection only). Ctrl-C to stop." -ForegroundColor Cyan
  # cloudflared writes its normal log to stderr; Windows PowerShell 5.1 turns those lines into
  # errors, which would stop this window under "Stop" (seen 1 Dec). It also writes its own log
  # file, which demo.ps1 reads to print the link.
  $ErrorActionPreference = "Continue"
  & $cloudflared tunnel --no-autoupdate --logfile $tunnelLog --url "http://127.0.0.1:$relayPort" 2>&1 |
    ForEach-Object { "$_" }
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

Step "Checking free memory (RAM budget, ADR-018; docs/demo/checklist.md)"
# Expected peak private memory of each profile, measured 23 Nov (eval/results/ram_profile.csv).
$needMb = @{ "" = 4500; core = 2600; ar = 4500; live = 2600; world = 2600 }[$Profile]
$os = Get-CimInstance Win32_OperatingSystem
$freeMb = [int]($os.FreePhysicalMemory / 1024)
$label = if ($Profile) { "profile '$Profile'" } else { "all parts" }
Write-Host ("  Free RAM {0:N0} MB of {1:N0} MB; {2} needs about {3:N0} MB at its peak." -f $freeMb, ($os.TotalVisibleMemorySize / 1024), $label, $needMb)
if ($freeMb -lt $needMb) {
  Warn "Low memory: replies and speech may be slow. Close other apps first (checklist)."
}
$heavy = Get-Process -Name chrome, msedge, firefox, Spotify, ms-teams, ChatGPT, steam, Discord, Code -ErrorAction SilentlyContinue |
  Group-Object ProcessName | ForEach-Object { $_.Name }
if ($heavy) { Warn "Still running: $($heavy -join ', ') (each can hold hundreds of MB)." }

Step "Conversation model (Ollama, localhost only)"
$ollamaUp = Get-NetTCPConnection -State Listen -LocalPort 11434 -ErrorAction SilentlyContinue
if (-not $ollamaUp -and -not $Prepare) {
  if (Test-Path $ollamaExe) {
    Start-Process powershell -ArgumentList @("-NoExit", "-File", (Join-Path $repo "scripts\demo.ps1"), "-Only", "ollama")
    Start-Sleep -Seconds 4
    Write-Host "  Started Ollama with RAM-saving settings (flash attention, q8_0 KV cache, 1 model)."
  } else { Warn "Ollama is not installed or not on PATH." }
} elseif ($ollamaUp) {
  Write-Host "  Ollama is already running (the tray app): its RAM-saving settings are not applied."
  Write-Host "  To apply them, quit Ollama from the tray, then run this script again."
}
try {
  # Warm the model Django will use for Japanese (FR-CHAT-08): the JLPT-tuned lotl-jlpt once
  # `ollama create` has installed it, otherwise the base model. Only one is ever loaded.
  $model = "qwen2.5:1.5b"
  $tags = Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 10
  if ($tags.models | Where-Object { $_.name -in @("lotl-jlpt", "lotl-jlpt:latest") }) { $model = "lotl-jlpt" }
  $body = @{ model = $model; prompt = ""; keep_alive = $keepAlive; options = @{ num_ctx = $numCtx } } | ConvertTo-Json
  Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/generate" -Method Post -Body $body -ContentType "application/json" -TimeoutSec 180 | Out-Null
  Write-Host "  $model loaded (context $numCtx) and kept in memory for $keepAlive after the last turn"
} catch { Warn "Ollama did not answer: start the Ollama app, then run this script again." }

Step "Preparing the database and content"
Push-Location (Join-Path $repo "backend")
$env:DJANGO_ALLOWED_HOSTS = "localhost,127.0.0.1,$ip"
& $py manage.py migrate -v0
& $py manage.py seed_n5
& $py manage.py seed_n4
& $py manage.py seed_examples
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
if ($Profile -eq "live" -and -not $liveReady) {
  Warn "Live rooms are not installed: run 'npm ci --ignore-scripts' in services\realtime. Starting without them."
}
if ($Tunnel -and -not (Test-Path $cloudflared)) {
  throw "cloudflared not found. See docs/demo/checklist.md (download cloudflared.exe from Cloudflare's GitHub releases)."
}
if ($webOn -or $Tunnel) {
  # Rebuild the web export when the app changed or it was built for another API address.
  $marker = Join-Path $webDist ".lotl-api"
  $newest = (Get-ChildItem (Join-Path $repo "mobile\src") -Recurse -File | Measure-Object LastWriteTime -Maximum).Maximum
  $stale = -not (Test-Path $marker) -or ((Get-Content $marker -Raw).Trim() -ne $webApi) -or
    ((Get-Item $marker).LastWriteTime -lt $newest)
  if ($stale) {
    Step "Building the web app for the laptop (a few minutes the first time)"
    Push-Location (Join-Path $repo "mobile")
    $env:EXPO_PUBLIC_API_BASE_URL = $webApi
    $env:NODE_OPTIONS = "--max-old-space-size=3072"
    npx expo export --platform web
    $built = $LASTEXITCODE -eq 0
    Remove-Item Env:EXPO_PUBLIC_API_BASE_URL, Env:NODE_OPTIONS -ErrorAction SilentlyContinue
    Pop-Location
    if ($built) { Set-Content -Encoding ascii $marker $webApi } else { Warn "The web build failed; the laptop page may be out of date." }
  } else {
    Write-Host "  Web app is up to date ($webDist)."
  }
}
if ($Prepare) { return }

# --- Refuse to start next to an earlier run ------------------------------------------------
# A second Django can share port 8001 with an old one on Windows, and the old one (started
# with an earlier Wi-Fi address in ALLOWED_HOSTS) then answers the phone with 400 DisallowedHost
# (seen 23 Nov). The app shows "could not reach the learning server".
$busy = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalPort -in @($relayPort, $djangoPort, $asrPort, $visionPort, $realtimePort, $webPort) } |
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
if ($liveReady) { $parts = @("api", "realtime", "relay", "expo") }
if ($webOn -and -not $Tunnel) { $parts += "web" }   # with -Tunnel the relay serves the web app
if ($arReady) { $parts = @("vision") + $parts }
if ($voiceReady) { $parts = @("asr") + $parts }
if ($Tunnel) { $parts += "tunnel" }
$extra = @()
if ($Profile) { $extra += @("-Profile", $Profile) }
if ($Tunnel) { $extra += "-Tunnel" }
if ($NoVoice) { $extra += "-NoVoice" }
if ($NoAR) { $extra += "-NoAR" }
if ($Tunnel) {
  # A tunnel left over from an earlier run keeps the log locked and would show its old link (seen 1 Dec).
  Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*lotl-tunnel.log*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500
  Remove-Item $tunnelLog -ErrorAction SilentlyContinue
  if (Test-Path $tunnelLog) { Warn "Could not clear the old tunnel log ($tunnelLog); close old tunnel windows." }
}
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
if ($webOn) {
  # One browser window for the laptop side of the live room.
  $livePage = if ($Tunnel) { "http://127.0.0.1:$relayPort/live" } else { "http://127.0.0.1:$webPort/live" }
  Start-Process $livePage
  Write-Host "Laptop: sign in with the second account in the browser window, then Talk live." -ForegroundColor Green
}

if ($Tunnel) {
  # cloudflared names the link before it knows it can connect, so wait until the tunnel is
  # registered (works) or its pre-check fails (network blocks it), then say which.
  $link = $null
  $state = "waiting"
  foreach ($i in 1..45) {
    if (Test-Path $tunnelLog) {
      if (-not $link) {
        $m = Select-String -Path $tunnelLog -Pattern "https://[a-z0-9-]+\.trycloudflare\.com" | Select-Object -First 1
        if ($m) { $link = $m.Matches[0].Value }
      }
      if (Select-String -Path $tunnelLog -Pattern "Registered tunnel connection" -Quiet) { $state = "up"; break }
      # The log file is JSON ("hard_fail":true); the console shows hard_fail=true.
      if (Select-String -Path $tunnelLog -Pattern 'hard_fail"?\s*[:=]\s*true' -Quiet) { $state = "blocked"; break }
    }
    Start-Sleep -Seconds 1
  }
  if ($link -and $state -eq "up") {
    Set-Clipboard -Value $link
    Write-Host ""
    Write-Host "  Public link for evaluators (copied to the clipboard):" -ForegroundColor Green
    Write-Host "      $link" -ForegroundColor Green
    Write-Host "  Web: open it in any browser. Health: $link/api/health/" -ForegroundColor Green
    Write-Host "  It changes on every start and works only while this laptop runs the demo."
  } elseif ($state -eq "blocked") {
    # Managed networks (e.g. campus Wi-Fi) often block the tunnel's outbound port 7844 (seen 1 Dec).
    Warn "This network blocks Cloudflare tunnels (outbound port 7844). Switch the laptop to a phone"
    Warn "hotspot or another Wi-Fi, close the demo windows and run this script again."
  } else {
    Warn "The tunnel is not connected yet: check the 'tunnel' window (internet connection?)."
    if ($link) { Write-Host "  Its link, once connected: $link" }
  }
}

# Read-only check: only Node should be reachable from the network.
$exposed = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalAddress -notin @("127.0.0.1", "::1") -and $_.LocalPort -in @($relayPort, $djangoPort, $asrPort, $visionPort, $realtimePort, 8081, 11434) } |
  ForEach-Object { (Get-Process -Id $_.OwningProcess).ProcessName } | Sort-Object -Unique
if ($exposed | Where-Object { $_ -ne "node" }) { Warn "Non-Node programs listening on the network: $($exposed -join ', ')" }
Write-Host "Demo account history (once, after signing up on the phone):  & '$py' backend\manage.py seed_demo --latest"
