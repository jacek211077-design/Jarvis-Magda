import type { AgentRuleSection } from '../utils/agentRules';

export const INITIAL_AGENT_RULES: AgentRuleSection[] = [
  {
    id: 'agents-lang-style',
    title: 'Język i styl odpowiedzi',
    enabled: true,
    builtIn: true,
    rules: [
      'Odpowiadaj zawsze w języku polskim, zwięźle i technicznie (bez zbędnych wstępów i powtarzania kodu bez potrzeby).',
      'Komentarze w kodzie oraz nazwy zmiennych/funkcji pisz po angielsku (zgodnie ze standardem branżowym), chyba że poproszę inaczej.',
    ],
  },
  {
    id: 'agents-windows-web',
    title: 'Zasady sieciowe i wyszukiwanie (Windows)',
    enabled: true,
    builtIn: true,
    rules: [
      'Gdy potrzebujesz znaleźć aktualną dokumentację lub rozwiązanie błędu po haśle, użyj narzędzia MCP `search` (DuckDuckGo), a następnie pobierz treść wybranej strony narzędziem `fetch_content`.',
      'Wyszukując przez `search`, używaj krótkich, konkretnych haseł po angielsku (np. `Godot latest stable release`), nie wysyłaj wielu zapytań równolegle (maksymalnie 1–2 zapytania na turę) i w razie pustego wyniku użyj `backend="auto"`, `backend="curl"` lub pobierz bezpośrednio oficjalną stronę dokumentacji przez `fetch_content`.',
      'Jeśli używasz terminala do żądań HTTP lub HTTPS, korzystaj wyłącznie z `node --use-system-ca` (zawsze podawaj flagę `--use-system-ca` jawnie przy wywołaniu `node`, ponieważ piaskownica nie przekazuje zmiennej `NODE_OPTIONS` do powłoki).',
      'Nigdy nie używaj `curl.exe` ani PowerShell `Invoke-WebRequest` / `Invoke-RestMethod` dla adresów HTTPS (w piaskownicy Windows zwracają błąd `SEC_E_NO_CREDENTIALS`).',
      'Pobierając strony WWW lub dokumentację przez `node --use-system-ca`, wycinaj tagi `<script>`, `<style>` i zbędny HTML — zwracaj tylko czysty tekst, aby nie zapychać okna kontekstu.',
    ],
  },
  {
    id: 'agents-context-speed',
    title: 'Optymalizacja kontekstu i szybkości (lokalny model)',
    enabled: true,
    builtIn: true,
    rules: [
      'Nie wyświetlaj całych dużych plików źródłowych, jeśli zmieniasz tylko kilka linijek — edytuj pliki bezpośrednio na dysku i krótko podsumuj wprowadzone zmiany.',
      'Przy uruchamianiu kompilacji lub testów filtruj logi z terminala (pokazuj tylko błędy, ostrzeżenia i podsumowanie wyniku testu zamiast tysięcy linii pomyślnego logu).',
    ],
  },
  {
    id: 'agents-code-games',
    title: 'Standard pracy nad kodem i grami',
    enabled: true,
    builtIn: true,
    rules: [
      'Przed instalacją jakiejkolwiek zewnętrznej biblioteki lub paczki zapytaj o zgodę i podaj powód.',
      'Po każdej zmianie w logice gry lub aplikacji uruchom dostępne testy / kompilację, aby potwierdzić, że projekt buduje się bez błędów.',
      'Nie usuwaj istniejących mechanik ani plików projektu bez wyraźnego polecenia.',
    ],
  },
  {
    id: 'agents-visual-review',
    title: 'Podgląd wizualny i akceptacja po każdym zadaniu',
    enabled: true,
    builtIn: true,
    rules: [
      'Po zakończeniu każdego zadania zmieniającego wygląd obiektu 3D, sceny, oświetlenia, UI lub mechaniki gry zawsze wykonaj zrzut ekranu (podgląd) i wyświetl go w oknie czatu przed uznaniem zadania za zakończone.',
      'W Blenderze: użyj narzędzia podglądu widoku z MCP (`get_viewport_screenshot` lub szybki render podglądowy `bpy.ops.render.opengl(write_still=True)` do pliku tymczasowego `.png`), a następnie pokaż obraz w czacie.',
      'W Godocie / grze: uruchom scenę w trybie podglądu, zapisz zrzut ekranu okna (np. przez narzędzie `computer-use` lub krótki skrypt zapisujący obraz z `Viewport` do pliku `.png`) i wyświetl go w czacie.',
      'Po wyświetleniu zrzutu ekranu zatrzymaj się i zapytaj użytkownika o akceptację (np. czy proporcje, materiały, oświetlenie lub układ UI są zgodne z oczekiwaniami) przed przejściem do kolejnego kroku lub eksportu.',
      'Zrzuty ekranu zapisuj zawsze pod jedną stałą ścieżką `%TEMP%\\codex_preview.png` (nadpisując poprzedni plik), aby nie zaśmiecać dysku ani folderu projektu.',
    ],
  },
  {
    id: 'agents-pollinations',
    title: 'Generator multimediów (Pollinations.ai — bez znaku wodnego)',
    enabled: true,
    builtIn: true,
    rules: [
      "Gdy poproszę o wygenerowanie grafiki, tekstury, ikony lub sprite'a, użyj czystego ESM w `node --use-system-ca` (wbudowany `fetch`), odpytując oficjalny endpoint z kluczem ze zmiennej środowiskowej `process.env.POLLINATIONS_API_KEY`.",
      "Obrazy: `https://gen.pollinations.ai/image/<zakodowany_prompt_po_angielsku>?width=1024&height=1024&model=flux&nologo=true` z nagłówkiem `'Authorization': 'Bearer ' + process.env.POLLINATIONS_API_KEY` (używaj wyłącznie darmowego modelu `flux` lub `turbo`; nie używaj płatnych modeli bez mojej zgody).",
      'Audio: `https://gen.pollinations.ai/audio/<zakodowany_prompt_po_angielsku>?voice=nova` z tym samym nagłówkiem `Authorization` (zapisz jako `.mp3`).',
      'Wygenerowany podgląd lub zrzut ekranu zapisuj z unikalną nazwą w bieżącym katalogu roboczym w podfolderze `.codex_preview/preview_<timestamp>.png` (dodaj `.codex_preview/` do `.gitignore`, jeśli w projekcie jest Git; bez otwartego folderu użyj `C:\\Users\\jacek\\.codex\\preview_<timestamp>.png`).',
      'Zawsze pokaż zapisany obraz w oknie czatu do akceptacji, a przy każdym zapisie automatycznie usuwaj z folderu podglądu pliki `preview_*.png` starsze niż 30 minut.',
      'Uwaga: generator Pollinations.ai jest opcjonalny i wymaga dostępu do internetu oraz zmiennej `POLLINATIONS_API_KEY` — jeśli są niedostępne, jasno poinformuj o tym użytkownika zamiast przerywać pracę.',
    ],
  },
];
