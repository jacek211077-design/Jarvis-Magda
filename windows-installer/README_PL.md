# Pakiet instalatora Windows 11 (`.exe`) dla ITACHI

To środowisko chmurowe działa na systemie Linux, dlatego nie można tu bezpośrednio skompilować binarnego pliku instalatora `.exe` dla Windows 11. Poniżej przygotowano kompletny zestaw, aby wygenerować **prawdziwy instalator NSIS (`.exe`)** jednym poleceniem na swoim komputerze.

## Opcja 1: Instalator `.exe` (Tauri 2 + NSIS — zalecane)

### Wymagania jednorazowe na Windows 11
1. **Node.js LTS** (`https://nodejs.org`)
2. **Rust (`rustup`)** (`https://rustup.rs`)
3. **Visual Studio C++ Build Tools** (z komponentem *Desktop development with C++* oraz *Windows 11 SDK*)
4. **WebView2 Runtime** (w Windows 11 jest już zainstalowany fabrycznie)

### Budowanie pliku `.exe`
Otwórz **PowerShell** w głównym folderze projektu ITACHI i uruchom:

```powershell
powershell -ExecutionPolicy Bypass -File .\windows-installer\build-exe-windows11.ps1
```

Gotowy instalator pojawi się w katalogu:
`src-tauri\target\release\bundle\nsis\ITACHI_0.1.0_x64-setup.exe`

## Opcja 2: Szybkie uruchomienie lokalne bez kompilacji (`.bat`)
Kliknij dwukrotnie `windows-installer\start-itachi-strata.bat`.

Panel uruchomi się na `http://localhost:3000`, dzięki czemu przeglądarka połączy się bezpośrednio z lokalnym serwerem **Strata** bez blokad HTTPS/mixed-content.

## Połączenie z lokalnym silnikiem Strata
- **Domyślny adres skonfigurowany w aplikacji:** `http://127.0.0.1:47831/v1` (model **Qwen 4** / `Qwen/Qwen4-35B-A3B`).
- **Alternatywny tryb CLI:** `strata launch --port 8080` (`http://127.0.0.1:8080/v1`).
- API zgodne z OpenAI (`/v1/models`, `/v1/chat/completions`) jest obsługiwane automatycznie — z końcówką `/v1` lub bez niej.

## Uwaga bezpieczeństwa przed publikacją
Przed umieszczeniem aplikacji w internecie lub publicznym repozytorium przenieś plik `public/assets/aistudio/Paste_December_29__2026_-_4_19PM_0afc4f39` poza katalog `public/`.
