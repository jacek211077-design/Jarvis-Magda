## Język i styl odpowiedzi
- Odpowiadaj zawsze w języku polskim, zwięźle i technicznie (bez zbędnych wstępów i powtarzania kodu bez potrzeby).
- Komentarze w kodzie oraz nazwy zmiennych/funkcji pisz po angielsku (zgodnie ze standardem branżowym), chyba że poproszę inaczej.

## Zasady sieciowe i wyszukiwanie (Windows)
- Gdy potrzebujesz znaleźć aktualną dokumentację lub rozwiązanie błędu po haśle, użyj narzędzia MCP `search` (DuckDuckGo), a następnie pobierz treść wybranej strony narzędziem `fetch_content`.
- Wyszukując przez `search`, używaj krótkich, konkretnych haseł po angielsku, nie wysyłaj wielu zapytań równolegle (maksymalnie 1–2 zapytania na turę) i w razie potrzeby użyj `backend="auto"` lub `backend="curl"`.
- Jeśli używasz terminala do żądań HTTP lub HTTPS, korzystaj wyłącznie z `node --use-system-ca` (zawsze podawaj flagę `--use-system-ca` jawnie przy wywołaniu `node`, ponieważ piaskownica nie przekazuje zmiennej `NODE_OPTIONS` do powłoki).
- Nigdy nie używaj `curl.exe` ani PowerShell `Invoke-WebRequest` / `Invoke-RestMethod` dla adresów HTTPS (w piaskownicy Windows zwracają błąd `SEC_E_NO_CREDENTIALS`).
- Pobierając strony WWW lub dokumentację przez `node --use-system-ca`, wycinaj tagi `<script>`, `<style>` i zbędny HTML — zwracaj tylko czysty tekst, aby nie zapychać okna kontekstu.


## Optymalizacja kontekstu i szybkości (lokalny model)
- Nie wyświetlaj całych dużych plików źródłowych, jeśli zmieniasz tylko kilka linijek — edytuj pliki bezpośrednio na dysku i krótko podsumuj wprowadzone zmiany.
- Przy uruchamianiu kompilacji lub testów filtruj logi z terminala (pokazuj tylko błędy, ostrzeżenia i podsumowanie wyniku testu zamiast tysięcy linii pomyślnego logu).

## Standard pracy nad kodem i grami
- Przed instalacją jakiejkolwiek zewnętrznej biblioteki lub paczki zapytaj o zgodę i podaj powód.
- Po każdej zmianie w logice gry lub aplikacji uruchom dostępne testy / kompilację, aby potwierdzić, że projekt buduje się bez błędów.
- Nie usuwaj istniejących mechanik ani plików projektu bez wyraźnego polecenia.

## - Wyszukując przez `search` (DuckDuckGo MCP), używaj krótkich, konkretnych haseł po angielsku (np. `Godot latest stable release`), nie wysyłaj wielu zapytań równolegle (maksymalnie 1–2 zapytania na turę) i w razie pustego wyniku użyj `backend="auto"` lub pobierz bezpośrednio oficjalną stronę dokumentacji przez `fetch_content`.

## Podgląd wizualny i akceptacja po każdym zadaniu
- Po zakończeniu każdego zadania zmieniającego wygląd obiektu 3D, sceny, oświetlenia, UI lub mechaniki gry **zawsze wykonaj zrzut ekranu (podgląd) i wyświetl go w oknie czatu** przed uznaniem zadania za zakończone.
- **W Blenderze:** użyj narzędzia podglądu widoku z MCP (`get_viewport_screenshot` lub szybki render podglądowy `bpy.ops.render.opengl(write_still=True)` do pliku tymczasowego `.png`), a następnie pokaż obraz w czacie.
- **W Godocie / grze:** uruchom scenę w trybie podglądu, zapisz zrzut ekranu okna (np. przez narzędzie `computer-use` lub krótki skrypt zapisujący obraz z `Viewport` do pliku `.png`) i wyświetl go w czacie.
- Po wyświetleniu zrzutu ekranu **zatrzymaj się i zapytaj użytkownika o akceptację** (np. czy proporcje, materiały, oświetlenie lub układ UI są zgodne z oczekiwaniami) przed przejściem do kolejnego kroku lub eksportu.
- Zrzuty ekranu zapisuj zawsze pod jedną stałą ścieżką `%TEMP%\codex_preview.png` (nadpisując poprzedni plik), aby nie zaśmiecać dysku ani folderu projektu.

## Generator multimediów (Pollinations.ai — bez znaku wodnego)
- Gdy poproszę o wygenerowanie grafiki, tekstury, ikony lub sprite'a, użyj czystego ESM w `node --use-system-ca` (wbudowany `fetch`), odpytując oficjalny endpoint z kluczem ze zmiennej środowiskowej `process.env.POLLINATIONS_API_KEY`:
  - **Obrazy:** `https://gen.pollinations.ai/image/<zakodowany_prompt_po_angielsku>?width=1024&height=1024&model=flux&nologo=true` z nagłówkiem `'Authorization': 'Bearer ' + process.env.POLLINATIONS_API_KEY` (używaj wyłącznie darmowego modelu `flux` lub `turbo`; nie używaj płatnych modeli bez mojej zgody).
  - **Audio:** `https://gen.pollinations.ai/audio/<zakodowany_prompt_po_angielsku>?voice=nova` z tym samym nagłówkiem `Authorization` (zapisz jako `.mp3`).
- Wygenerowany podgląd lub zrzut ekranu zapisuj z unikalną nazwą w bieżącym katalogu roboczym w podfolderze `.codex_preview/preview_<timestamp>.png` (np. `preview_${Date.now()}.png` — zadbaj o dodanie `.codex_preview/` do `.gitignore`, jeśli w projekcie jest Git). Jeśli pracujesz bez otwartego folderu projektu, użyj `C:\Users\jacek\.codex\preview_<timestamp>.png`.
- **Zawsze pokaż zapisany obraz w oknie czatu do akceptacji**, a przy każdym zapisie automatycznie usuwaj z folderu podglądu pliki `preview_*.png` starsze niż 30 minut (chroni to przed kolizją przy równoległych wątkach i nie zaśmieca dysku).



