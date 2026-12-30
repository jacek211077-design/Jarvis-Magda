@echo off
chcp 65001 >nul
title ITACHI — Lokalny start (Windows 11 + Strata)
echo ======================================================
echo   ITACHI — Lokalny System Inteligencji (Windows 11)
echo   Silnik domyslny: Strata (http://127.0.0.1:47831/v1, Qwen 4)
echo ======================================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo [BLAD] Nie wykryto Node.js. Zainstaluj Node.js LTS ze strony https://nodejs.org
  pause
  exit /b 1
)
echo [1/2] Instalacja/weryfikacja zaleznosci...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo [BLAD] Instalacja zaleznosci nie powiodla sie.
  pause
  exit /b 1
)
echo [2/2] Uruchamianie lokalnego panelu na http://localhost:3000 ...
start "" "http://localhost:3000"
call npm run dev
