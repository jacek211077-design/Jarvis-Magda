#Requires -Version 5.1
<#
  Skrypt budujacy prawdziwy instalator .exe (NSIS / Tauri 2) dla Windows 11.
  Uruchom w katalogu projektu ITACHI w PowerShell:
    powershell -ExecutionPolicy Bypass -File .\windows-installer\build-exe-windows11.ps1
#>
$ErrorActionPreference = "Stop"

Write-Host "=== ITACHI — Kreator instalatora .exe (Windows 11, Tauri 2 + NSIS) ===" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Brak Node.js. Zainstaluj wersje LTS ze strony https://nodejs.org"
}
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
  throw "Brak Rust (cargo). Zainstaluj rustup ze strony https://rustup.rs oraz narzedzia MSVC Build Tools."
}

Write-Host "[1/4] Instalacja zaleznosci frontendu..." -ForegroundColor Yellow
npm install

Write-Host "[2/4] Budowanie produkcyjnego pakietu Vite (dist/)..." -ForegroundColor Yellow
npm run build

Write-Host "[3/4] Inicjalizacja Tauri 2 (jesli brak folderu src-tauri)..." -ForegroundColor Yellow
if (-not (Test-Path "src-tauri\tauri.conf.json")) {
  npx --yes @tauri-apps/cli@2 init --ci --app-name "ITACHI" --window-title "ITACHI — Lokalny System Inteligencji" --frontend-dist "../dist" --dev-url "http://localhost:3000" --before-dev-command "npm run dev" --before-build-command "npm run build"
}

Write-Host "[4/4] Kompilacja instalatora .exe (NSIS)..." -ForegroundColor Yellow
npx --yes @tauri-apps/cli@2 build --bundles nsis

Write-Host ""
Write-Host "Gotowe! Instalator .exe znajduje sie w katalogu:" -ForegroundColor Green
Write-Host "  src-tauri\target\release\bundle\nsis\" -ForegroundColor Green
