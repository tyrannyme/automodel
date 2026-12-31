param(
    [Parameter(Mandatory = $true)][string]$ToolsDirectory,
    [Parameter(Mandatory = $true)][string]$EnvironmentFile
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Path $ToolsDirectory -Force | Out-Null
$ToolsDirectory = (Resolve-Path -LiteralPath $ToolsDirectory).Path

$archive = Join-Path $ToolsDirectory 'godot.zip'
$destination = Join-Path $ToolsDirectory 'godot'
$godot = Join-Path $destination 'Godot_v4.7.2-stable_win64_console.exe'
if (-not (Test-Path -LiteralPath $archive)) {
    Invoke-WebRequest -OutFile $archive -MaximumRetryCount 5 -RetryIntervalSec 15 `
        -Uri 'https://github.com/godotengine/godot-builds/releases/download/4.7.2-stable/Godot_v4.7.2-stable_win64.exe.zip'
}
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne '731980f9608d61333e5baf54a2ef17210acc7a538446c0cb9969f002aca1e953') {
    throw 'Checksum mismatch for godot.zip'
}
if (-not (Test-Path -LiteralPath $godot)) {
    Expand-Archive -LiteralPath $archive -DestinationPath $destination -Force
}
$godotVersion = & $godot --version
if ($LASTEXITCODE -ne 0 -or $godotVersion.Trim() -ne '4.7.2.stable.official.ed1daf0bf') {
    throw 'Expected Godot 4.7.2.stable.official.ed1daf0bf'
}

"CATKIT_GODOT=$godot" | Out-File -FilePath $EnvironmentFile -Encoding utf8 -Append
