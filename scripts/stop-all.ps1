#Requires -Version 5.1
<#
Stops everything started by start-all.ps1, using the PIDs recorded in
logs/.pids.json. Uses `taskkill /T /F` (not Stop-Process) because each
tracked PID is a cmd.exe wrapper - the real node process is a child of
it, and only /T (tree) reliably kills that child too.

Docker infra is left running by default (fast to leave up between runs).
Pass -Infra to also bring the docker-compose stack down.
#>

param(
  [switch]$Infra
)

$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$pidFile = Join-Path $root 'logs\.pids.json'

if (-not (Test-Path $pidFile)) {
  Write-Host "No logs\.pids.json found - nothing tracked to stop."
} else {
  $procs = Get-Content $pidFile | ConvertFrom-Json
  foreach ($name in $procs.PSObject.Properties.Name) {
    $targetId = $procs.$name
    if (Get-Process -Id $targetId -ErrorAction SilentlyContinue) {
      Write-Host "Stopping $name (pid $targetId)..."
      taskkill /PID $targetId /T /F | Out-Null
    } else {
      Write-Host "$name (pid $targetId) already stopped."
    }
  }
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}

if ($Infra) {
  Write-Host "==> Stopping Docker infra..."
  docker compose -f (Join-Path $root 'infra\docker-compose.yml') down
} else {
  Write-Host "Docker infra left running. Use 'npm run dev:stop -- -Infra' to stop it too."
}
