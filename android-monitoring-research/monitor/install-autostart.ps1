# PC Command Center — Install Native Agent Autostart (pc-hub.exe)
# Builds pc-hub.exe if missing, removes any legacy Node task, and installs pc-hub.exe to %LOCALAPPDATA%\PCCommandCenter.

$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$ExePath   = Join-Path $ScriptDir 'pc-hub.exe'
$BuildPs1  = Join-Path $ScriptDir 'build.ps1'

if (-not (Test-Path $ExePath)) {
    & $BuildPs1
}

# Clean up legacy Scheduled Task / Node agent if present
$legacyTask = Get-ScheduledTask -TaskName 'PCCommandCenterAgent' -ErrorAction SilentlyContinue
if ($legacyTask) {
    Stop-ScheduledTask -TaskName 'PCCommandCenterAgent' -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName 'PCCommandCenterAgent' -Confirm:$false
}
$legacyNode = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -like '*pc-hub.js*' }
foreach ($p in $legacyNode) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
}

# Copy to %LOCALAPPDATA%\PCCommandCenter and register HKCU Run entry
$installDir  = Join-Path $env:LOCALAPPDATA 'PCCommandCenter'
$installedExe = Join-Path $installDir 'pc-hub.exe'
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
Get-Process -Name 'pc-hub' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 300
Copy-Item -Path $ExePath -Destination $installedExe -Force
Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'PCCommandCenterAgent' -Value "`"$installedExe`" --run"

# Launch completely detached via WMI Win32_Process.Create so it survives terminal/job exit
$res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine      = "`"$installedExe`" --run"
    CurrentDirectory = $installDir
}
if ($res.ReturnValue -ne 0) {
    throw "Failed to start $installedExe (Win32_Process.Create returned $($res.ReturnValue))"
}
Start-Sleep -Seconds 3

$statePath = Join-Path (Join-Path $env:LOCALAPPDATA 'PCCommandCenter') 'agent.json'
if (Test-Path $statePath) {
    $st = Get-Content -Path $statePath -Raw | ConvertFrom-Json
    if ($st.synced) {
        Write-Host "Native outbound agent installed and SYNCED (v$($st.version), PID $($st.pid)) -> $($st.serverUrl)" -ForegroundColor Green
    } else {
        Write-Host "Native outbound agent installed (PID $($st.pid)), waiting for sync: $($st.lastError)" -ForegroundColor Yellow
    }
} else {
    Write-Host "Installed pc-hub.exe, waiting for agent.json state..." -ForegroundColor Yellow
}
