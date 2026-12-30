export function getWindowsLauncherBat(): string {
  return [
    '@echo off',
    'chcp 65001 >nul',
    'title MAGDA — Lokalny start (Windows 11 + Strata)',
    'echo ======================================================',
    'echo   MAGDA — Lokalna Asystentka AI (Windows 11)',
    'echo   Silnik domyslny: Strata (http://127.0.0.1:47831/v1, Qwen 4)',
    'echo ======================================================',
    'echo.',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo [BLAD] Nie wykryto Node.js. Zainstaluj Node.js LTS ze strony https://nodejs.org',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [1/2] Instalacja/weryfikacja zaleznosci...',
    'call npm.cmd install --legacy-peer-deps --no-audit --no-fund',
    'if errorlevel 1 (',
    '  echo [BLAD] Instalacja zaleznosci nie powiodla sie.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [2/2] Uruchamianie lokalnego panelu na http://localhost:3000 ...',
    'start "" "http://localhost:3000"',
    'call npm.cmd run dev',
    '',
  ].join('\r\n');
}

export function getElectronInstallerBat(): string {
  return [
    '@echo off',
    'chcp 65001 >nul',
    'title MAGDA — Budowanie instalatora Windows 11 (.exe)',
    'echo ======================================================',
    'echo   MAGDA — Kreator instalatora .exe (Windows 11 NSIS)',
    'echo ======================================================',
    'echo.',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo [BLAD] Nie wykryto Node.js. Zainstaluj Node.js LTS ze strony https://nodejs.org',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [1/3] Sprawdzanie i instalacja zaleznosci...',
    'call npm.cmd install --legacy-peer-deps --no-audit --no-fund',
    'if errorlevel 1 (',
    '  echo [BLAD] Instalacja zaleznosci nie powiodla sie.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [2/3] Budowanie zoptymalizowanego pakietu frontendu...',
    'if exist "dist" rmdir /s /q "dist"',
    'call npm.cmd run build',
    'if errorlevel 1 (',
    '  echo [BLAD] Budowanie frontendu nie powiodlo sie.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [3/3] Pakowanie instalatora Windows (.exe NSIS)...',
    'call npx.cmd --yes electron-builder --win --config electron-builder.json',
    'if errorlevel 1 (',
    '  echo [BLAD] Tworzenie instalatora nie powiodlo sie.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo.',
    'echo ======================================================',
    'echo   Sukces! Instalator .exe zostal utworzony w katalogu:',
    'echo   instalator-windows\\MAGDA Setup 1.0.0.exe',
    'echo ======================================================',
    'explorer "instalator-windows"',
    'pause',
    '',
  ].join('\r\n');
}

export function getWindowsInstallerPs1(): string {
  return [
    '#Requires -Version 5.1',
    '<#',
    '  Skrypt budujacy instalator .exe (NSIS / Tauri 2) dla Windows 11.',
    '  Uruchom w katalogu projektu MAGDA w PowerShell:',
    '    powershell -ExecutionPolicy Bypass -File .\\windows-installer\\build-exe-windows11.ps1',
    '#>',
    '$ErrorActionPreference = "Stop"',
    '',
    'Write-Host "=== MAGDA — Kreator instalatora .exe (Windows 11, Tauri 2 + NSIS) ===" -ForegroundColor Cyan',
    '',
    'if (-not (Get-Command node -ErrorAction SilentlyContinue)) {',
    '  throw "Brak Node.js. Zainstaluj wersje LTS ze strony https://nodejs.org"',
    '}',
    'if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {',
    '  throw "Brak Rust (cargo). Zainstaluj rustup ze strony https://rustup.rs oraz narzedzia MSVC Build Tools."',
    '}',
    '',
    'Write-Host "[1/4] Instalacja zaleznosci frontendu..." -ForegroundColor Yellow',
    'npm install',
    '',
    'Write-Host "[2/4] Budowanie produkcyjnego pakietu Vite (dist/)..." -ForegroundColor Yellow',
    'npm run build',
    '',
    'Write-Host "[3/4] Inicjalizacja Tauri 2 (jesli brak folderu src-tauri)..." -ForegroundColor Yellow',
    'if (-not (Test-Path "src-tauri\\tauri.conf.json")) {',
    '  npx --yes @tauri-apps/cli@2 init --ci --app-name "MAGDA" --window-title "MAGDA — Lokalna Asystentka AI" --frontend-dist "../dist" --dev-url "http://localhost:3000" --before-dev-command "npm run dev" --before-build-command "npm run build"',
    '}',
    '',
    'Write-Host "[4/4] Kompilacja instalatora .exe (NSIS)..." -ForegroundColor Yellow',
    'npx --yes @tauri-apps/cli@2 build --bundles nsis',
    '',
    'Write-Host ""',
    'Write-Host "Gotowe! Instalator .exe znajduje sie w katalogu:" -ForegroundColor Green',
    'Write-Host "  src-tauri\\target\\release\\bundle\\nsis\\" -ForegroundColor Green',
    '',
  ].join('\r\n');
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
