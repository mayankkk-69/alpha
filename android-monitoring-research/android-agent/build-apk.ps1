# PC Command Center — Build Lightweight Android Telemetry Agent (.apk)
# Uses JDK 17 + Android SDK build-tools directly (no Gradle download required).

param(
    [string]$ServerUrl = 'https://buildnarch.com/frontend',
    [string]$ApiToken = '',
    [string]$OutFile = ''
)

$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$RootDir   = Split-Path $ScriptDir -Parent
if ([string]::IsNullOrWhiteSpace($OutFile)) {
    $OutFile = Join-Path $ScriptDir 'pc-hub-android.apk'
}

# Locate Android SDK
$sdk = if ($env:ANDROID_HOME -and (Test-Path $env:ANDROID_HOME)) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (-not (Test-Path $sdk)) { throw "Android SDK not found at $sdk" }

$btDir = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory | Sort-Object Name -Descending | Select-Object -First 1
$plDir = Get-ChildItem (Join-Path $sdk 'platforms') -Directory | Sort-Object Name -Descending | Select-Object -First 1
if (-not $btDir -or -not $plDir) { throw 'Android SDK build-tools or platform jar missing.' }

$aapt2     = Join-Path $btDir.FullName 'aapt2.exe'
$d8        = Join-Path $btDir.FullName 'd8.bat'
$zipalign  = Join-Path $btDir.FullName 'zipalign.exe'
$apksigner = Join-Path $btDir.FullName 'apksigner.bat'
$androidJar = Join-Path $plDir.FullName 'android.jar'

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
Load-DotEnv (Join-Path $RootDir '.env') $envMap
Load-DotEnv (Join-Path (Join-Path $RootDir 'frontend') '.env') $envMap

if ([string]::IsNullOrWhiteSpace($ApiToken)) {
    $ApiToken = if ($envMap.ContainsKey('PC_HUB_API_TOKEN')) { $envMap['PC_HUB_API_TOKEN'] } else { 'pc-hub-local-token-change-me' }
}

$agentUrl = $ServerUrl.Trim().TrimEnd('/')
if (-not ($agentUrl -match '\.php$')) { $agentUrl = "$agentUrl/agent.php" }

function Escape-Java([string]$s) {
    return $s.Replace('\', '\\').Replace('"', '\"')
}

$workDir = Join-Path $ScriptDir 'build'
if (Test-Path $workDir) { Remove-Item -Path $workDir -Recurse -Force }
$classesDir = Join-Path $workDir 'classes'
$genDir     = Join-Path $workDir 'gen\com\pccommandcenter\agent'
New-Item -ItemType Directory -Path $classesDir, $genDir -Force | Out-Null

# Generate BuildConfig.java with baked server URL + token
$buildCfg = @"
package com.pccommandcenter.agent;
public final class BuildConfig {
    public static final String VERSION = "1.0.0-android";
    public static final String SERVER_URL = "$(Escape-Java $agentUrl)";
    public static final String API_TOKEN = "$(Escape-Java $ApiToken)";
}
"@
$buildCfgPath = Join-Path $genDir 'BuildConfig.java'
[System.IO.File]::WriteAllText($buildCfgPath, $buildCfg, (New-Object System.Text.UTF8Encoding($false)))

# 1. Compile Java -> .class (Java 11 bytecode for Android d8 compatibility)
$javaFiles = @(Get-ChildItem (Join-Path $ScriptDir 'src') -Recurse -Filter '*.java' | ForEach-Object { $_.FullName })
$javaFiles += $buildCfgPath
& javac -encoding UTF-8 --release 11 -classpath $androidJar -d $classesDir @javaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed ($LASTEXITCODE)" }

# 2. Convert .class -> classes.dex via d8
$classFiles = @(Get-ChildItem $classesDir -Recurse -Filter '*.class' | ForEach-Object { $_.FullName })
& $d8 --min-api 26 --lib $androidJar --output $workDir @classFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed ($LASTEXITCODE)" }

# 3. Link AndroidManifest.xml -> unsigned APK via aapt2
$unalignedApk = Join-Path $workDir 'unaligned.apk'
$alignedApk   = Join-Path $workDir 'aligned.apk'
& $aapt2 link -I $androidJar --manifest (Join-Path $ScriptDir 'AndroidManifest.xml') -o $unalignedApk
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed ($LASTEXITCODE)" }

# 4. Pack classes.dex into the APK zip
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($unalignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip, (Join-Path $workDir 'classes.dex'), 'classes.dex', [System.IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
} finally {
    $zip.Dispose()
}

# 5. Align APK
& $zipalign -f -p 4 $unalignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed ($LASTEXITCODE)" }

# 6. Create local keystore (if needed) and sign APK
$keystore = Join-Path $ScriptDir 'debug.keystore'
if (-not (Test-Path $keystore)) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & keytool -genkeypair -keystore $keystore -storepass android -keypass android `
        -alias pccommandcenter -keyalg RSA -keysize 2048 -validity 10000 `
        -dname "CN=PC Command Center,O=Local,C=US" 2>&1 | Out-Null
    $ktExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($ktExit -ne 0) { throw "keytool failed ($ktExit)" }
}

& $apksigner sign --ks $keystore --ks-pass pass:android --key-pass pass:android --ks-key-alias pccommandcenter --out $OutFile $alignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner failed ($LASTEXITCODE)" }

# Clean up .idsig sidecar if created
$idsig = "$OutFile.idsig"
if (Test-Path $idsig) { Remove-Item $idsig -Force -ErrorAction SilentlyContinue }

$fi = Get-Item $OutFile
Write-Host "Built & signed $OutFile ($([math]::Round($fi.Length / 1KB, 1)) KB) -> $agentUrl" -ForegroundColor Green
