# PC Command Center — Build Zero-Dependency Standalone Windows Agent (pc-hub.exe)
# Uses Windows built-in .NET Framework csc.exe (no .NET SDK, Node.js, or Python required).
# Bakes .env defaults into pc-hub.exe while keeping pc-hub.cs free of secrets.

param(
    [string]$OutFile = '',
    [string]$ServerUrl = '',
    [string]$ApiToken = '',
    [string]$UpdateUrl = '',
    [string]$AgentHost = '',
    [string]$AgentPort = ''
)

$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$SourceCs  = Join-Path $ScriptDir 'pc-hub.cs'
if ([string]::IsNullOrWhiteSpace($OutFile)) {
    $OutFile = Join-Path $ScriptDir 'pc-hub.exe'
}

$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
    $csc = 'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
}
if (-not (Test-Path $csc)) {
    throw 'Could not find Windows .NET Framework csc.exe.'
}

function Load-DotEnv([string]$Path, [hashtable]$Map) {
    if (-not (Test-Path $Path)) { return }
    foreach ($raw in (Get-Content -Path $Path -Encoding UTF8)) {
        $line = $raw.Trim()
        if ($line.Length -eq 0 -or $line.StartsWith('#')) { continue }
        $eq = $line.IndexOf('=')
        if ($eq -le 0) { continue }
        $k = $line.Substring(0, $eq).Trim()
        $v = $line.Substring($eq + 1).Trim()
        if ($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) {
            $v = $v.Substring(1, $v.Length - 2)
        }
        $Map[$k] = $v
    }
}

$envMap = @{}
$rootDir = Split-Path $ScriptDir -Parent
Load-DotEnv (Join-Path $rootDir '.env') $envMap
Load-DotEnv (Join-Path (Join-Path $rootDir 'frontend') '.env') $envMap
Load-DotEnv (Join-Path $ScriptDir '.env') $envMap

function Get-Val([string]$Override, [string]$Key, [string]$Fallback) {
    if (-not [string]::IsNullOrWhiteSpace($Override)) { return $Override.Trim() }
    if ($envMap.ContainsKey($Key) -and -not [string]::IsNullOrWhiteSpace($envMap[$Key])) { return $envMap[$Key].Trim() }
    return $Fallback
}

function Escape-CsString([string]$Val) {
    return $Val.Replace('\', '\\').Replace('"', '\"')
}

$cfgHost     = Get-Val $AgentHost 'HOST' '0.0.0.0'
$cfgPort     = Get-Val $AgentPort 'PORT' '0'
$cfgToken    = Get-Val $ApiToken  'PC_HUB_API_TOKEN' 'pc-hub-local-token-change-me'
$cfgSrvUrl   = Get-Val $ServerUrl 'PC_HUB_SERVER_URL' ''
$cfgUpdUrl   = Get-Val $UpdateUrl 'PC_HUB_UPDATE_URL' 'http://127.0.0.1/ALPHA/android-monitoring-research/frontend/update.php'
if (-not [string]::IsNullOrWhiteSpace($ServerUrl) -and [string]::IsNullOrWhiteSpace($UpdateUrl)) {
    $base = $ServerUrl.Trim().TrimEnd('/')
    if ($base -match '\.php$') { $base = $base.Substring(0, $base.LastIndexOf('/')) }
    $cfgUpdUrl = "$base/update.php"
}
$cfgAutoUpd  = Get-Val ''         'PC_HUB_AUTO_UPDATE' '1'
$cfgUpdInt   = Get-Val ''         'PC_HUB_UPDATE_INTERVAL_SEC' '60'

$code = Get-Content -Path $SourceCs -Raw -Encoding UTF8
$code = $code.Replace('__PC_HUB_HOST__',                (Escape-CsString $cfgHost))
$code = $code.Replace('__PC_HUB_PORT__',                (Escape-CsString $cfgPort))
$code = $code.Replace('__PC_HUB_API_TOKEN__',           (Escape-CsString $cfgToken))
$code = $code.Replace('__PC_HUB_SERVER_URL__',          (Escape-CsString $cfgSrvUrl))
$code = $code.Replace('__PC_HUB_UPDATE_URL__',          (Escape-CsString $cfgUpdUrl))
$code = $code.Replace('__PC_HUB_AUTO_UPDATE__',         (Escape-CsString $cfgAutoUpd))
$code = $code.Replace('__PC_HUB_UPDATE_INTERVAL_SEC__', (Escape-CsString $cfgUpdInt))

$tempCs = Join-Path $env:TEMP ("pc-hub-build-" + [Guid]::NewGuid().ToString('N') + '.cs')
try {
    Set-Content -Path $tempCs -Value $code -Encoding UTF8

    & $csc `
        /nologo `
        /target:winexe `
        /optimize+ `
        /platform:anycpu `
        /r:System.dll `
        /r:System.Core.dll `
        /r:System.Drawing.dll `
        /r:System.Management.dll `
        /r:System.Web.Extensions.dll `
        /r:System.Windows.Forms.dll `
        "/out:$OutFile" `
        $tempCs

    if ($LASTEXITCODE -ne 0) {
        throw "csc.exe failed with exit code $LASTEXITCODE"
    }

    $fi = Get-Item $OutFile
    $sha = (Get-FileHash -Path $OutFile -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host "Built $OutFile ($([math]::Round($fi.Length / 1KB, 1)) KB) | SHA-256: $sha" -ForegroundColor Green
} finally {
    if (Test-Path $tempCs) {
        Remove-Item $tempCs -Force -ErrorAction SilentlyContinue
    }
}
