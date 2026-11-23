<#
.SYNOPSIS
  Read-only RAM report: memory per component of the prototype (Workstream R, L-17).

.DESCRIPTION
  Takes one or more snapshots of every running process, groups them by component
  (Django, relay, ASR service, vision service, Ollama, Metro/Node, browser, IDE, background
  apps such as Spotify/Teams, Windows memory compression, other)
  and appends one aggregate row per group to eval/results/ram_profile.csv.

  It only reads (Get-Process, Get-CimInstance). It starts, stops and changes nothing, and it
  writes no command lines, window titles or user data: only group names and megabytes.

  Usage (from the repository root):
      .\scripts\ram-report.ps1 -Scenario idle
      .\scripts\ram-report.ps1 -Scenario demo -Samples 5 -IntervalS 2 -Note "IDE open"
  With several samples, the CSV holds the median and the peak working set per group.
#>
param(
  [Parameter(Mandatory = $true)][string]$Scenario,
  [ValidateRange(1, 120)][int]$Samples = 1,
  [ValidateRange(1, 60)][int]$IntervalS = 2,
  [string]$Note = "",
  [string]$OutFile = ""
)
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
if (-not $OutFile) { $OutFile = Join-Path $repo "eval\results\ram_profile.csv" }
$groups = @("django", "relay", "asr", "vision", "ollama", "metro_node", "browser", "ide",
  "background_apps", "mem_compression", "other")

function Get-Group($name, $cmd) {
  $n = $name.ToLowerInvariant()
  $c = if ($cmd) { $cmd.ToLowerInvariant() } else { "" }
  if ($n -like "python*" -and $c -match "manage\.py") { return "django" }
  if ($n -eq "node") {
    if ($c -match "api-relay\.mjs") { return "relay" }
    if ($c -match "services[\\/]asr" -or $c -match "server\.mjs\s+8002") { return "asr" }
    if ($c -match "services[\\/]vision" -or $c -match "server\.mjs\s+8003") { return "vision" }
    return "metro_node"
  }
  if ($n -like "ollama*" -or $n -like "llama*") { return "ollama" }
  if ($n -in @("msedge", "chrome", "firefox", "brave", "opera")) { return "browser" }
  if ($n -in @("code", "claude", "cursor", "idea64", "pycharm64")) { return "ide" }
  if ($n -eq "memory compression") { return "mem_compression" }
  if ($n -in @("spotify", "ms-teams", "chatgpt", "steam", "steamwebhelper", "onedrive",
      "discord", "slack", "zoom", "whatsapp", "telegram")) { return "background_apps" }
  return "other"
}

function Get-Median([double[]]$xs) {
  $s = $xs | Sort-Object
  $k = $s.Count
  if ($k -eq 0) { return 0 }
  if ($k % 2) { return $s[($k - 1) / 2] }
  return ($s[$k / 2 - 1] + $s[$k / 2]) / 2
}

$snaps = @()
for ($i = 0; $i -lt $Samples; $i++) {
  if ($i -gt 0) { Start-Sleep -Seconds $IntervalS }
  $cmds = @{}
  Get-CimInstance Win32_Process | ForEach-Object { $cmds[[int]$_.ProcessId] = $_.CommandLine }
  $acc = @{}
  foreach ($g in $groups) { $acc[$g] = [pscustomobject]@{ n = 0; ws = 0.0; priv = 0.0 } }
  foreach ($p in Get-Process) {
    $g = Get-Group $p.ProcessName $cmds[[int]$p.Id]
    $acc[$g].n += 1
    $acc[$g].ws += $p.WorkingSet64
    $acc[$g].priv += $p.PrivateMemorySize64
  }
  $os = Get-CimInstance Win32_OperatingSystem
  $snaps += [pscustomobject]@{
    acc = $acc
    total = [double]$os.TotalVisibleMemorySize / 1024   # KB -> MB
    free = [double]$os.FreePhysicalMemory / 1024
  }
}

$stamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
$osTotal = [math]::Round((Get-Median ($snaps | ForEach-Object { $_.total })), 0)
$osFree = [math]::Round((Get-Median ($snaps | ForEach-Object { $_.free })), 0)
$osFreeMin = [math]::Round((($snaps | ForEach-Object { $_.free }) | Measure-Object -Minimum).Minimum, 0)
$rows = foreach ($g in $groups) {
  $ws = $snaps | ForEach-Object { $_.acc[$g].ws / 1MB }
  $pv = $snaps | ForEach-Object { $_.acc[$g].priv / 1MB }
  [pscustomobject]@{
    timestamp_utc = $stamp
    scenario = $Scenario
    group = $g
    samples = $Samples
    process_count = [int](Get-Median ($snaps | ForEach-Object { $_.acc[$g].n }))
    working_set_mb = [math]::Round((Get-Median $ws), 0)
    working_set_peak_mb = [math]::Round(($ws | Measure-Object -Maximum).Maximum, 0)
    private_mb = [math]::Round((Get-Median $pv), 0)
    os_total_mb = $osTotal
    os_free_mb = $osFree
    os_free_min_mb = $osFreeMin
    note = $Note
  }
}

$rows | Format-Table group, process_count, working_set_mb, working_set_peak_mb, private_mb -AutoSize
$used = $osTotal - $osFree
$sumWs = ($rows | Measure-Object working_set_mb -Sum).Sum
Write-Host ("Scenario '{0}': OS used {1} MB of {2} MB, free {3} MB (min {4}); sum of working sets {5} MB" -f `
  $Scenario, $used, $osTotal, $osFree, $osFreeMin, $sumWs)

$dir = Split-Path -Parent $OutFile
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
$rows | Export-Csv -Path $OutFile -NoTypeInformation -Append -Encoding utf8
Write-Host "Appended $($rows.Count) rows to $OutFile"
