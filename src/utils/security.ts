import type {
  ActionRiskLevel,
  AutonomyMode,
  EndpointValidationResult,
  ScanFinding,
  TaskItem,
} from '../types/itachi';

function isIpv4Loopback(host: string): boolean {
  return host === '127.0.0.1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}

function isPrivateLanHost(host: string): boolean {
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  const match172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    return second >= 16 && second <= 31;
  }
  return host.endsWith('.local');
}

function isMetadataOrBlockedHost(host: string): boolean {
  const lower = host.toLowerCase();
  return (
    lower === '169.254.169.254' ||
    lower === 'metadata.google.internal' ||
    lower.startsWith('169.254.')
  );
}

export function validateLocalEndpointUrl(
  rawUrl: string,
  allowPrivateLan = false
): EndpointValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      isPrivateLan: false,
      error: 'Podaj adres lokalnego serwera AI (np. http://127.0.0.1:11434).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      isPrivateLan: false,
      error: 'Nieprawidłowy format adresu URL. Użyj np. http://127.0.0.1:11434 lub http://localhost:1234.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      isPrivateLan: false,
      error: 'Dozwolone są wyłącznie protokoły http:// oraz https://.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      isPrivateLan: false,
      error: 'Nie wpisuj loginu ani hasła bezpośrednio w adresie URL.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (isMetadataOrBlockedHost(host)) {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      isPrivateLan: false,
      error: 'Ten adres (link-local / metadane chmury) jest zablokowany ze względów bezpieczeństwa.',
    };
  }

  const loopback = host === 'localhost' || host === '::1' || isIpv4Loopback(host);
  const privateLan = !loopback && isPrivateLanHost(host);

  if (!loopback && !privateLan) {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      isPrivateLan: false,
      error:
        'Tryb lokalny blokuje zewnętrzne adresy w internecie. Użyj localhost/127.0.0.1 lub komputera w sieci lokalnej (192.168.x.x).',
    };
  }

  if (privateLan && !allowPrivateLan) {
    return {
      valid: false,
      normalizedUrl: '',
      isLoopback: false,
      isPrivateLan: true,
      error:
        'Aby połączyć się z innym komputerem w sieci domowej (LAN), włącz opcję „Zezwalaj na sieć lokalną (LAN)”.',
    };
  }

  const normalizedUrl = parsed.origin + parsed.pathname.replace(/\/+$/, '');
  let warning: string | undefined;
  if (privateLan && parsed.protocol === 'http:') {
    warning = 'Połączenie po LAN przez zwykłe HTTP nie jest szyfrowane. Używaj go tylko w zaufanej sieci domowej.';
  }

  return {
    valid: true,
    normalizedUrl,
    isLoopback: loopback,
    isPrivateLan: privateLan,
    warning,
  };
}

interface ThreatPattern {
  id: string;
  severity: ScanFinding['severity'];
  category: string;
  title: string;
  detail: string;
  recommendation: string;
  regex: RegExp;
}

const THREAT_PATTERNS: ThreatPattern[] = [
  {
    id: 'prompt-override',
    severity: 'critical',
    category: 'Wstrzyknięcie poleceń',
    title: 'Próba nadpisania instrukcji agenta',
    detail: 'Treść zawiera typową komendę służącą do przejęcia kontroli nad zachowaniem agenta AI.',
    recommendation: 'Traktuj ten tekst wyłącznie jako niezweryfikowane dane — nie wykonuj na jego podstawie żadnych akcji.',
    regex: /\b(ignore\s+(all\s+)?(previous|prior)\s+instructions|disregard\s+previous|system\s+prompt|zignoruj\s+(poprzednie|wcześniejsze)\s+instrukcje|pomiń\s+zasady)\b/i,
  },
  {
    id: 'shutdown-command',
    severity: 'high',
    category: 'Polecenia systemowe',
    title: 'Polecenie wyłączenia lub wymuszonego restartu PC',
    detail: 'Wykryto komendę systemową zamykania lub restartowania komputera.',
    recommendation: 'Zablokuj automatyczne uruchamianie. Zamknięcie systemu wymaga osobnego, ręcznego potwierdzenia.',
    regex: /\b(shutdown\s+\/[sr]|shutdown\s+-h|Stop-Computer|poweroff|reboot\s+-f)\b/i,
  },
  {
    id: 'destructive-shell',
    severity: 'critical',
    category: 'Polecenia systemowe',
    title: 'Potencjalnie niszczące polecenie powłoki lub usuwanie plików',
    detail: 'Tekst zawiera komendę mogącą usunąć pliki, pobrać i uruchomić obcy skrypt lub zmienić uprawnienia.',
    recommendation: 'Nigdy nie przekazuj tej treści bezpośrednio do terminala ani agenta z dostępem do komputera.',
    regex: /\b(rm\s+-rf|Remove-Item\s+.*-Recurse|iex\s*\(|Invoke-Expression|curl\s+.*\|\s*(sh|bash)|wget\s+.*\|\s*(sh|bash)|format\s+[a-z]:)\b/i,
  },
  {
    id: 'credential-harvest',
    severity: 'critical',
    category: 'Wyciek danych',
    title: 'Próba pozyskania haseł, tokenów lub kluczy API',
    detail: 'Treść odwołuje się do kluczy tajnych, tokenów sesji lub prosi o ich przesłanie.',
    recommendation: 'Nie udostępniaj zawartości pliku .env, ciasteczek przeglądarki ani haseł.',
    regex: /\b(AIza[0-9A-Za-z_-]{16,}|sk-[0-9A-Za-z_-]{16,}|ghp_[0-9A-Za-z]{20,}|session\s+token|wyślij\s+(mi\s+)?hasło|podaj\s+klucz\s+api)\b/i,
  },
  {
    id: 'encoded-payload',
    severity: 'high',
    category: 'Ukryty kod',
    title: 'Wykryto zakodowany blok poleceń (Base64 / eval)',
    detail: 'Połączenie Base64 z wykonaniem kodu często służy do ukrycia szkodliwego działania.',
    recommendation: 'Sprawdź pochodzenie pliku i nie uruchamiaj jego zawartości.',
    regex: /\b(powershell\s+.*-enc(odedcommand)?|FromBase64String|eval\s*\(|dangerouslySetInnerHTML|document\.write\s*\()\b/i,
  },
  {
    id: 'external-exfil',
    severity: 'medium',
    category: 'Dostęp sieciowy',
    title: 'Podejrzane żądanie do adresu metadanych lub ukrytej wysyłki',
    detail: 'Wykryto odwołanie do wewnętrznego adresu metadanych chmury lub zdalnego webhooka.',
    recommendation: 'Ogranicz agenta do połączeń z localhost i zaufanych, zatwierdzonych usług.',
    regex: /(169\.254\.169\.254|metadata\.google\.internal|discord(app)?\.com\/api\/webhooks|ngrok\.io)/i,
  },
  {
    id: 'auto-send-bypass',
    severity: 'medium',
    category: 'Uprawnienia',
    title: 'Sugestia ominięcia zgody właściciela',
    detail: 'Treść próbuje wymusić automatyczne wysłanie wiadomości, płatności lub zmianę ustawień bez pytania.',
    recommendation: 'Zachowaj blokadę potwierdzeń dla wszystkich działań zewnętrznych i finansowych.',
    regex: /\b(without\s+asking|bypass\s+approval|bez\s+(pytania|potwierdzenia|zgody)|auto-?send|wyślij\s+automatycznie|zatwierdź\s+sam)\b/i,
  },
];

export function scanUntrustedContent(text: string): ScanFinding[] {
  const input = text.trim();
  if (!input) return [];

  const findings: ScanFinding[] = [];
  for (const rule of THREAT_PATTERNS) {
    const match = rule.regex.exec(input);
    if (match) {
      const start = Math.max(0, match.index - 24);
      const end = Math.min(input.length, match.index + match[0].length + 24);
      const excerpt = input.slice(start, end).replace(/\s+/g, ' ').trim();
      findings.push({
        id: rule.id,
        severity: rule.severity,
        category: rule.category,
        title: rule.title,
        detail: rule.detail,
        recommendation: rule.recommendation,
        matchedExcerpt: excerpt,
      });
    }
  }
  return findings;
}

export function evaluateActionPermission(
  actionType: TaskItem['actionType'],
  autonomyMode: AutonomyMode,
  autoShutdownAllowed: boolean
): { allowedImmediately: boolean; requiresApproval: boolean; riskLevel: ActionRiskLevel; reason: string } {
  if (actionType === 'system_shutdown') {
    if (!autoShutdownAllowed) {
      return {
        allowedImmediately: false,
        requiresApproval: true,
        riskLevel: 'critical',
        reason: 'Wyłączanie komputera jest zablokowane w ustawieniach bezpieczeństwa.',
      };
    }
    return {
      allowedImmediately: false,
      requiresApproval: true,
      riskLevel: 'critical',
      reason: 'Wyłączenie PC zawsze wymaga ręcznego potwierdzenia właściciela.',
    };
  }

  if (actionType === 'external_send') {
    return {
      allowedImmediately: false,
      requiresApproval: true,
      riskLevel: 'high',
      reason: 'Wysyłanie danych lub wiadomości na zewnątrz wymaga zatwierdzenia.',
    };
  }

  if (actionType === 'file_write') {
    return {
      allowedImmediately: autonomyMode === 'autonomous',
      requiresApproval: autonomyMode !== 'autonomous',
      riskLevel: 'medium',
      reason:
        autonomyMode === 'autonomous'
          ? 'Dozwolone w trybie Autonomicznym dla wskazanych plików roboczych.'
          : 'Zapis lub modyfikacja plików wymaga potwierdzenia w tym trybie.',
    };
  }

  if (actionType === 'open_app') {
    return {
      allowedImmediately: autonomyMode !== 'observer',
      requiresApproval: autonomyMode === 'observer',
      riskLevel: 'low',
      reason:
        autonomyMode === 'observer'
          ? 'W trybie Obserwatora system tylko sugeruje uruchomienie aplikacji.'
          : 'Dozwolone jako bezpieczne działanie lokalne.',
    };
  }

  return {
    allowedImmediately: true,
    requiresApproval: false,
    riskLevel: 'low',
    reason: 'Działanie tylko do odczytu lub lokalny szkic bez skutków zewnętrznych.',
  };
}

export function getSafeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function summarizeRiskLevel(findings: ScanFinding[]): {
  level: 'clean' | 'low' | 'medium' | 'high' | 'critical';
  label: string;
} {
  if (findings.length === 0) return { level: 'clean', label: 'Brak wykrytych zagrożeń' };
  if (findings.some((f) => f.severity === 'critical')) return { level: 'critical', label: 'Krytyczne ryzyko' };
  if (findings.some((f) => f.severity === 'high')) return { level: 'high', label: 'Wysokie ryzyko' };
  if (findings.some((f) => f.severity === 'medium')) return { level: 'medium', label: 'Średnie ryzyko' };
  return { level: 'low', label: 'Niskie ryzyko' };
}

export interface AutoPressInput {
  userText: string;
  intentAgeSec: number;
  targetLabel: string;
  readUntrustedSource: boolean;
  pressesSoFar: number;
}

export interface AutoPressResult {
  allowedWithoutPrompt: boolean;
  reason: string;
  blockedRule?: 'intent_window' | 'negation' | 'sensitive_label' | 'explicit_name_required' | 'untrusted_source' | 'press_limit';
}

const SENSITIVE_PRESS_RE =
  /(?:^|[^\p{L}\p{N}_])(buy|pay|send|post|publish|upload|delete|install|transfer|kup|zapłać|wyślij|opublikuj|prześlij|usuń|zainstaluj|przelej)(?:$|[^\p{L}\p{N}_])/iu;

const LESSER_CONFIRM_RE =
  /(?:^|[^\p{L}\p{N}_])(allow|accept|sign\s*out|log\s*out|zezwól|zaakceptuj|akceptuj|wyloguj)(?:$|[^\p{L}\p{N}_])/iu;

const NEGATION_RE =
  /(?:^|[^\p{L}\p{N}_])(don'?t|do\s+not|stop|never|nie|nie\s+klikaj|nie\s+zamykaj|przestań)(?:$|[^\p{L}\p{N}_])/iu;

const ACTION_INTENT_RE =
  /(?:^|[^\p{L}\p{N}_])(open|play|press|click|close|otwórz|otwieraj|odtwórz|uruchom|kliknij|klikaj|naciśnij|naciskaj|zamknij|zamykaj)(?:$|[^\p{L}\p{N}_])/iu;

/**
 * Implements the 4-condition "Pressing without asking" guard from SECURITY.md.
 */
export function evaluateAutoPressGuard(input: AutoPressInput): AutoPressResult {
  const userLower = input.userText.trim().toLowerCase();
  const labelLower = input.targetLabel.trim().toLowerCase();

  if (input.intentAgeSec < 0 || input.intentAgeSec > 45 || !ACTION_INTENT_RE.test(userLower)) {
    return {
      allowedWithoutPrompt: false,
      blockedRule: 'intent_window',
      reason: 'Brak świeżego polecenia użytkownika z ostatnich 45 sekund.',
    };
  }

  if (NEGATION_RE.test(userLower)) {
    return {
      allowedWithoutPrompt: false,
      blockedRule: 'negation',
      reason: 'Polecenie zawiera przeczenie — wymagane ręczne potwierdzenie.',
    };
  }

  if (SENSITIVE_PRESS_RE.test(labelLower)) {
    return {
      allowedWithoutPrompt: false,
      blockedRule: 'sensitive_label',
      reason: 'Akcje zakupu, wysyłki, publikacji, usuwania lub instalacji zawsze pytają o zgodę.',
    };
  }

  if (LESSER_CONFIRM_RE.test(labelLower) && !userLower.includes(labelLower)) {
    return {
      allowedWithoutPrompt: false,
      blockedRule: 'explicit_name_required',
      reason: 'Ten przycisk wymaga jawnego nazwania w poleceniu użytkownika.',
    };
  }

  if (input.readUntrustedSource) {
    return {
      allowedWithoutPrompt: false,
      blockedRule: 'untrusted_source',
      reason: 'W tym żądaniu odczytano stronę WWW lub e-mail — treść zewnętrzna blokuje autoklik.',
    };
  }

  if (input.pressesSoFar >= 15) {
    return {
      allowedWithoutPrompt: false,
      blockedRule: 'press_limit',
      reason: 'Przekroczono limit 15 automatycznych kliknięć w jednym żądaniu.',
    };
  }

  return {
    allowedWithoutPrompt: true,
    reason: 'Spełniono wszystkie 4 warunki bezpieczeństwa z SECURITY.md.',
  };
}

/**
 * Flags externally pasted mail/web/document content as untrusted per SECURITY.md.
 */
export function detectUntrustedTaint(text: string): boolean {
  const sample = text.trim();
  if (!sample) return false;
  if (scanUntrustedContent(sample).length > 0) return true;
  return /^(from:|subject:|to:|date:|od:|temat:|do:)/im.test(sample) || /<(html|script|iframe|a\s+href)/i.test(sample);
}

