# automodel-setup.ps1 OLD NEW: installs version 1.4.2, updates it as its own updater does, uses Automodel and removes it.
# All of it silent, for this user only, and the packs stay. It refuses to start where any version is installed or was used.
param([Parameter(Mandatory = $true)][string]$Old, [Parameter(Mandatory = $true)][string]$New)
$ErrorActionPreference = 'Stop'
$Old = (Resolve-Path -LiteralPath $Old).Path
$New = (Resolve-Path -LiteralPath $New).Path
$before = Join-Path $env:LOCALAPPDATA 'Programs\catkit'
$after = Join-Path $env:LOCALAPPDATA 'Programs\automodel-native'
$data = Join-Path $env:APPDATA 'CatKit'

function Assert([bool]$Passed, [string]$What) {
    if (-not $Passed) { throw "Setup check failed: $What" }
    Write-Output "ok: $What"
}
function Get-Entry([string]$Hive, [string]$Name) {
    Get-ItemProperty "${Hive}:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*" -ErrorAction SilentlyContinue |
        Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -like "$Name*" }
}
function Invoke-Setup([string]$File, [string[]]$Arguments) {
    $process = Start-Process -Wait -PassThru -FilePath $File -ArgumentList $Arguments
    Assert ($process.ExitCode -eq 0) "$(Split-Path -Leaf $File) $Arguments exits with 0"
}

foreach ($mine in $before, $after, $data) {
    if (Test-Path -LiteralPath $mine) { throw "$mine exists. This test installs and removes both, so run it on another machine or user account. Nothing was changed." }
}

Invoke-Setup $Old '/S'
Assert (Test-Path "$before\catkit.exe") 'the older version is installed'
$kept = Join-Path $data 'packs-data\mine.txt'
New-Item -ItemType Directory -Path (Split-Path $kept) -Force | Out-Null
Set-Content -LiteralPath $kept -Value 'mine'

Invoke-Setup $New @('--updated', '/S')
Assert (Test-Path "$after\automodel.exe") 'Automodel is installed'
Assert (@(Get-Entry HKCU 'Automodel').Count -eq 1 -and @(Get-Entry HKCU 'CatKit').Count -eq 0 -and @(Get-Entry HKLM 'Automodel').Count -eq 0) 'it took the older version''s place in the list, for this user only'
Assert ((Get-Content -LiteralPath $kept) -eq 'mine') 'the older library stays'
python "$PSScriptRoot\..\..\automodel\tests\package.py" "$after\automodel.exe" "$after\automodel.com" "$after\catkit.com"
Assert ($LASTEXITCODE -eq 0) 'it is the command, also under its other name'
& "$before\resources\bin\catkit.cmd" version --json
Assert ($LASTEXITCODE -eq 0) 'what the older version saved in an agent''s settings leads to it'

Invoke-Setup "$after\Uninstall Automodel.exe" '/S'
$deadline = (Get-Date).AddSeconds(60)
while ((Test-Path "$after\automodel.exe") -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
Assert (-not (Test-Path "$after\automodel.exe")) 'uninstalling removes it'
Assert (@(Get-Entry HKCU 'Automodel').Count -eq 0) 'uninstalling removes the list entry'
Assert ((Get-Content -LiteralPath $kept) -eq 'mine') 'uninstalling keeps the packs'
# It wasn't there at the start, so all of it is this test's.
Remove-Item -LiteralPath $data -Recurse
