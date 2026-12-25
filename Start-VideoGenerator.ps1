$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Write-Host 'Open http://127.0.0.1:8766 in your browser.'
& "$PSScriptRoot\..\..\.venv\Scripts\python.exe" "$PSScriptRoot\local-video-generator.py"
