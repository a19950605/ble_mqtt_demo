# One-time / update setup for the shop-PC camera agent
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

# Windows often has `py` but not `python` on PATH
$Py = $null
if (Get-Command python -ErrorAction SilentlyContinue) { $Py = "python" }
elseif (Get-Command py -ErrorAction SilentlyContinue) { $Py = "py" }
else {
  Write-Host "Python not found. Install 3.11+ from https://www.python.org/downloads/ (tick Add to PATH), or use the py launcher." -ForegroundColor Red
  exit 1
}

if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
  Write-Host "Created camera/.env — edit RTSP_URL / BRIDGE_URL if needed" -ForegroundColor Yellow
}

if (-not (Test-Path .venv)) {
  & $Py -m venv .venv
}

& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\pip.exe install -r requirements.txt

Write-Host ""
Write-Host "OK. Next:" -ForegroundColor Green
Write-Host "  1) Keep website running (local npm run dev OR AWS)"
Write-Host "  2) Edit camera/.env  BRIDGE_URL=http://127.0.0.1:8787   (or http://YOUR-EC2:8787)"
Write-Host "  3) Run:  .\run.ps1"
