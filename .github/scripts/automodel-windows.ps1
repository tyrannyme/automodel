# Finishes on Windows what automodel-linux.sh prepared: links both programs in FOLDER and puts what the package needs in FOLDER\windows.
param([Parameter(Mandatory = $true)][string]$Folder)
$ErrorActionPreference = 'Stop'
$Folder = (Resolve-Path -LiteralPath $Folder).Path
foreach ($name in 'command', 'window') {
    Push-Location (Join-Path $Folder $name)
    powershell -NoProfile -ExecutionPolicy Bypass -File finish.ps1
    if ($LASTEXITCODE) { throw "$name doesn't link" }
    Pop-Location
}
$to = New-Item -ItemType Directory -Path (Join-Path $Folder 'windows')
Copy-Item "$Folder\command\blood0.exe" "$to\automodel.exe"
Copy-Item "$Folder\window\blood0.exe" "$to\automodel-window.exe"
Copy-Item "$Folder\window\wgpu_native.dll" "$to\"
Copy-Item "$Folder\helper\*" "$to\" -Recurse
& "$to\automodel.exe" version --json
if ($LASTEXITCODE) { throw "The command doesn't start" }
