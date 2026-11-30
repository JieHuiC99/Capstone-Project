<#
.SYNOPSIS
  Deploy the committed code to the hosted-demo server (ADR-022), using Windows' built-in ssh/scp.

.DESCRIPTION
  Sends tracked files only (git archive of HEAD: no .env, no node_modules), unpacks them on the
  server in /opt/lotl/app and rebuilds and restarts the containers. The server never holds GitHub
  credentials; its secrets live only in /opt/lotl/.env, which you create there yourself.

  First time on a new server:
      ssh -i <key> <user>@<host> 'bash -s' < deploy/server/setup-vm.sh
      then create /opt/lotl/.env from deploy/server/env.template.

  Deploy:
      .\deploy\server\push.ps1 -Target azureuser@lotl-fyp.southeastasia.cloudapp.azure.com -Key C:\path\key.pem
#>
param(
  [Parameter(Mandatory = $true)][string]$Target,
  [Parameter(Mandatory = $true)][string]$Key
)
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $repo

$dirty = git status --porcelain --untracked-files=no
if ($dirty) { Write-Host "  ! Uncommitted changes are NOT deployed (only HEAD is sent)." -ForegroundColor Yellow }
$commit = (git rev-parse --short HEAD).Trim()
$bundle = Join-Path $env:TEMP "lotl-deploy-$commit.tar.gz"
git archive --format=tar.gz -o $bundle HEAD
Write-Host "Bundle $commit ($([math]::Round((Get-Item $bundle).Length / 1MB, 1)) MB) -> $Target"

$ssh = @("-i", $Key, "-o", "ServerAliveInterval=30")
scp @ssh $bundle "${Target}:/opt/lotl/bundle.tar.gz"
if ($LASTEXITCODE -ne 0) { throw "Copy to the server failed." }

$remote = @'
set -e
test -f /opt/lotl/.env || { echo "Create /opt/lotl/.env first (deploy/server/env.template)."; exit 1; }
rm -rf /opt/lotl/app.new && mkdir -p /opt/lotl/app.new
tar -xzf /opt/lotl/bundle.tar.gz -C /opt/lotl/app.new
rm -rf /opt/lotl/app && mv /opt/lotl/app.new /opt/lotl/app
cd /opt/lotl/app
docker compose --env-file /opt/lotl/.env -f deploy/server/compose.yaml up -d --build
docker compose --env-file /opt/lotl/.env -f deploy/server/compose.yaml ps
'@
ssh @ssh $Target ($remote -replace "`r", "")
if ($LASTEXITCODE -ne 0) { throw "Build or restart on the server failed (see the output above)." }
Remove-Item $bundle
Write-Host "Deployed $commit." -ForegroundColor Green
