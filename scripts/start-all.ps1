#Requires -Version 5.1
<#
Starts the full Aegis stack with a single command: Docker infra
(Postgres+AGE, NATS, Redis, MinIO), all 8 NestJS services, and the
workspace-ui frontend.

Backend services run directly from their built dist/main.js (NOT via
`nx serve`). Two problems forced this:
  1. Launching 8 concurrent `nx serve` processes races the Nx daemon and
     can crash it (corrupts .nx/workspace-data, breaks the project graph).
  2. `nx serve`'s process tree (npx -> nx.js -> run-executor.js -> the
     actual node process) relays the real process's stdout back up through
     several layers; if that relay crashes (as in problem 1), the actual
     server keeps running but silently stops writing to its log file, and
     killing the broken relay processes can bring down the real server too.
Building once via `nx run-many` up front, then running each dist/main.js
as a single plain node process, sidesteps both: no daemon race, no relay
to break, real-time flushed logs, ordinary Stop-Process/taskkill works.

Each service is launched via Start-Process, which creates an independent
process (not a child of this PowerShell session's process/job tree). This
matters because processes started via `run_in_background` in an agent/tool
session are killed when that session exits - Start-Process detaches so
these survive.

Logs: aegis/logs/<service>.log (+ .err.log for stderr).
PIDs: aegis/logs/.pids.json (read by stop-all.ps1 to shut everything down).
#>

$ErrorActionPreference = 'Stop'

# Canonicalised (uppercase drive letter) on purpose. Node keys its module cache
# by resolved absolute path, and it does NOT normalise drive-letter case: launch
# a service via 'c:\...' and the webpack bundle loads 'c:\...\node_modules\
# @nestjs\core', while the @org/* workspace libs - being npm symlinks, which do
# get realpath-canonicalised to 'C:\...' - load a SECOND copy of it. Two
# Reflector classes, and every service dies at boot with a baffling
# "Nest can't resolve dependencies of the RolesGuard (?)".
$root = (Get-Item (Split-Path -Parent $PSScriptRoot)).FullName
if ($root -match '^([a-z]):') { $root = $root.Substring(0, 1).ToUpper() + $root.Substring(1) }

$logsDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logsDir | Out-Null
$pidFile = Join-Path $logsDir '.pids.json'

Write-Host "==> Starting infra (Postgres+AGE, NATS, Redis, MinIO) via Docker..." -ForegroundColor Cyan
docker compose -f (Join-Path $root 'infra\docker-compose.yml') up -d

$services = @(
  @{ Name = 'gateway';    Port = 3000 },
  @{ Name = 'iam';        Port = 3001 },
  @{ Name = 'chain-data'; Port = 3002 },
  @{ Name = 'pathfinder'; Port = 3003 },
  @{ Name = 'case-mgmt';  Port = 3004 },
  @{ Name = 'watchtower'; Port = 3005 },
  @{ Name = 'scribe';     Port = 3006 },
  @{ Name = 'realtime';   Port = 3007 }
)

Write-Host "==> Building all backend services (one Nx invocation, avoids daemon races)..." -ForegroundColor Cyan
Push-Location $root
$projectList = ($services | ForEach-Object { $_.Name }) -join ','
npx nx run-many --target=build --projects=$projectList
if ($LASTEXITCODE -ne 0) {
  Pop-Location
  throw "Build failed - fix compile errors before starting services (see output above)."
}
Pop-Location

$procs = @{}

foreach ($svc in $services) {
  $out = Join-Path $logsDir "$($svc.Name).log"
  $errOut = Join-Path $logsDir "$($svc.Name).err.log"
  $mainJs = Join-Path $root "apps\$($svc.Name)\dist\main.js"
  Write-Host "==> Starting $($svc.Name) (log: logs\$($svc.Name).log)"
  $p = Start-Process -FilePath 'node' `
    -ArgumentList "`"$mainJs`"" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $out `
    -RedirectStandardError $errOut `
    -PassThru
  $procs[$svc.Name] = $p.Id
}

# Frontend - build first if there's no prior production build to serve.
$feDir = Join-Path $root 'apps\workspace-ui'
if (-not (Test-Path (Join-Path $feDir '.next'))) {
  Write-Host "==> No prior workspace-ui build found, building now..." -ForegroundColor Cyan
  Push-Location $root
  npx nx run workspace-ui:build
  Pop-Location
}

$feOut = Join-Path $logsDir 'workspace-ui.log'
$feErrOut = Join-Path $logsDir 'workspace-ui.err.log'
Write-Host "==> Starting workspace-ui frontend (log: logs\workspace-ui.log)"
$p = Start-Process -FilePath 'cmd.exe' `
  -ArgumentList @('/c', 'npx next start -p 4200') `
  -WorkingDirectory $feDir `
  -WindowStyle Hidden `
  -RedirectStandardOutput $feOut `
  -RedirectStandardError $feErrOut `
  -PassThru
$procs['workspace-ui'] = $p.Id

$procs | ConvertTo-Json | Set-Content -Path $pidFile
Write-Host ""
Write-Host "==> Tracked PIDs written to logs\.pids.json (used by stop-all.ps1)" -ForegroundColor DarkGray

$ports = @{}
foreach ($svc in $services) { $ports[$svc.Name] = $svc.Port }
$ports['workspace-ui'] = 4200

Write-Host ""
Write-Host "==> Waiting for everything to come up..." -ForegroundColor Cyan
$deadline = (Get-Date).AddSeconds(60)
$pending = $ports.Keys | ForEach-Object { $_ }
while ($pending.Count -gt 0 -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 2
  $stillPending = @()
  foreach ($name in $pending) {
    $conn = Test-NetConnection -ComputerName localhost -Port $ports[$name] -WarningAction SilentlyContinue -InformationLevel Quiet
    if ($conn) {
      Write-Host "  [OK] $name (port $($ports[$name]))" -ForegroundColor Green
    } else {
      $stillPending += $name
    }
  }
  $pending = $stillPending
}

Write-Host ""
if ($pending.Count -gt 0) {
  Write-Host "Still waiting on: $($pending -join ', ')  -  check logs\<name>.log / logs\<name>.err.log" -ForegroundColor Yellow
} else {
  Write-Host "Everything is up." -ForegroundColor Green
}
Write-Host "Frontend: http://localhost:4200"
Write-Host "Stop everything with: npm run dev:stop"
