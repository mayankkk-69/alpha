# PC Command Center — Uninstall Native Agent Autostart
# Removes startup registry entry, any legacy Scheduled Task, and stops running agents.

$ErrorActionPreference = 'Continue'

$RunKey   = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$RunValue = 'PCCommandCenterAgent'
$InstallDirs = @(
    (Join-Path $env:ProgramData 'PCCommandCenter'),
    (Join-Path $env:LOCALAPPDATA 'PCCommandCenter')
)

if (Get-ItemProperty -Path $RunKey -Name $RunValue -ErrorAction SilentlyContinue) {
    Remove-ItemProperty -Path $RunKey -Name $RunValue -Force -ErrorAction SilentlyContinue
    Write-Host "Removed HKCU Run entry '$RunValue'." -ForegroundColor Green
}

$legacyTask = Get-ScheduledTask -TaskName 'PCCommandCenterAgent' -ErrorAction SilentlyContinue
if ($legacyTask) {
    Stop-ScheduledTask -TaskName 'PCCommandCenterAgent' -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName 'PCCommandCenterAgent' -Confirm:$false
    Write-Host "Removed legacy Scheduled Task 'PCCommandCenterAgent'." -ForegroundColor Green
}

Get-Process -Name 'pc-hub' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

$legacyNode = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -like '*pc-hub.js*' }
foreach ($p in $legacyNode) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
}

foreach ($dir in $InstallDirs) {
    if (Test-Path $dir) {
        Remove-Item -Path $dir -Recurse -Force -ErrorAction SilentlyContinue
        Write-Host "Removed $dir." -ForegroundColor Green
    }
}

Write-Host 'PC Command Center agent uninstalled.' -ForegroundColor Green
