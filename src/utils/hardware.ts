import type {
  BrowserDetectedHardware,
  GpuVendor,
  HardwareProfile,
  ModelRecommendation,
  ResourceProfile,
} from '../types/itachi';

export const HARDWARE_PRESETS: Array<{ id: string; label: string; profile: HardwareProfile }> = [
  {
    id: 'itachi-spec',
    label: 'Specyfikacja bazowa (i3-10105F / RTX 5060 Ti 16 GB)',
    profile: {
      profileName: 'Stacja robocza — profil ze specyfikacji',
      os: 'Windows 11',
      cpuModel: 'Intel Core i3-10105F',
      cpuThreads: 8,
      gpuVendor: 'nvidia',
      gpuModel: 'NVIDIA GeForce RTX 5060 Ti',
      vramGb: 16,
      ramGb: 16,
      storageKind: 'mixed',
      freeDiskGb: 180,
      displayResolution: '1920x1080',
      refreshRateHz: 100,
    },
  },
  {
    id: 'mid-12gb',
    label: 'Średnia półka GPU (12 GB VRAM / 32 GB RAM)',
    profile: {
      profileName: 'Zestaw z kartą 12 GB VRAM',
      os: 'Windows 11',
      cpuModel: 'AMD Ryzen 5 5600 / Intel i5-12400F',
      cpuThreads: 12,
      gpuVendor: 'nvidia',
      gpuModel: 'RTX 3060 / RTX 4070',
      vramGb: 12,
      ramGb: 32,
      storageKind: 'nvme',
      freeDiskGb: 300,
      displayResolution: '2560x1440',
      refreshRateHz: 144,
    },
  },
  {
    id: 'entry-8gb',
    label: 'Kompaktowe GPU (8 GB VRAM / 16 GB RAM)',
    profile: {
      profileName: 'Zestaw z kartą 8 GB VRAM',
      os: 'Windows 11 / Linux',
      cpuModel: 'Intel Core i5 / AMD Ryzen 5',
      cpuThreads: 12,
      gpuVendor: 'nvidia',
      gpuModel: 'RTX 4060 / RTX 3060 Ti',
      vramGb: 8,
      ramGb: 16,
      storageKind: 'nvme',
      freeDiskGb: 140,
      displayResolution: '1920x1080',
      refreshRateHz: 120,
    },
  },
  {
    id: 'cpu-only',
    label: 'Bez dedykowanego GPU (tylko CPU / 16 GB RAM)',
    profile: {
      profileName: 'Laptop / PC bez dedykowanej karty',
      os: 'Windows 11 / Linux',
      cpuModel: 'Wielordzeniowy CPU x64',
      cpuThreads: 8,
      gpuVendor: 'cpu_only',
      gpuModel: 'Grafika zintegrowana',
      vramGb: 0,
      ramGb: 16,
      storageKind: 'ssd',
      freeDiskGb: 100,
      displayResolution: '1920x1080',
      refreshRateHz: 60,
    },
  },
];

interface ModelTemplate {
  id: string;
  name: string;
  family: string;
  paramsLabel: string;
  quantization: string;
  baseWeightGb: number;
  kvPer4kGb: number;
  polishStrength: string;
  useCase: string;
  pullCommand: string;
}

const LOCAL_MODEL_CATALOG: ModelTemplate[] = [
  {
    id: 'strata-qwen4-35b-a3b',
    name: 'Qwen/Qwen4-35B-A3B',
    family: 'Strata · Qwen 4 (35B-A3B)',
    paramsLabel: '35B (A3B)',
    quantization: 'Strata Hybrid',
    baseWeightGb: 7.4,
    kvPer4kGb: 0.9,
    polishStrength: 'Bardzo wysoka',
    useCase: 'Zainstalowany u Ciebie model Qwen 4 MoE dla silnika Strata (GPU + RAM + NVMe/SSD)',
    pullCommand: 'strata launch --port 47831',
  },
  {
    id: 'strata-qwen36-35b-a3b',
    name: 'Qwen3.6-35B-A3B',
    family: 'Strata MoE · Qwen3.6 35B-A3B',
    paramsLabel: '35B (A3B)',
    quantization: 'Strata Hybrid',
    baseWeightGb: 7.2,
    kvPer4kGb: 0.9,
    polishStrength: 'Bardzo wysoka',
    useCase: 'Model MoE dla silnika Strata — aktywni eksperci w VRAM, reszta buforowana w RAM/SSD',
    pullCommand: 'strata launch --port 47831',
  },
  {
    id: 'strata-qwen38-flash-next',
    name: 'Qwen3.8-Flash-Next',
    family: 'Strata MoE · Qwen3.8 Flash',
    paramsLabel: '125B MoE',
    quantization: 'Strata Hybrid',
    baseWeightGb: 10.5,
    kvPer4kGb: 1.4,
    polishStrength: 'Bardzo wysoka',
    useCase: 'Duży model MoE uruchamiany hybrydowo w Strata (GPU + RAM + szybki NVMe/SSD)',
    pullCommand: 'strata launch --port 8080',
  },
  {
    id: 'qwen2.5-3b',
    name: 'qwen2.5:3b',
    family: 'Qwen 2.5',
    paramsLabel: '3B',
    quantization: 'Q4_K_M',
    baseWeightGb: 2.2,
    kvPer4kGb: 0.4,
    polishStrength: 'Podstawowa',
    useCase: 'Szybkie klasyfikacje, proste polecenia i praca w tle (Eco / Gaming)',
    pullCommand: 'ollama pull qwen2.5:3b',
  },
  {
    id: 'bielik-7b',
    name: 'SpeakLeash/bielik-7b-instruct-v0.1-gguf',
    family: 'Bielik (PL)',
    paramsLabel: '7B',
    quantization: 'Q4_K_M',
    baseWeightGb: 4.8,
    kvPer4kGb: 0.8,
    polishStrength: 'Bardzo wysoka',
    useCase: 'Naturalna polszczyzna, notatki, korespondencja i streszczenia',
    pullCommand: 'ollama pull hf.co/SpeakLeash/bielik-7b-instruct-v0.1-gguf:Q4_K_M',
  },
  {
    id: 'qwen2.5-7b',
    name: 'qwen2.5:7b',
    family: 'Qwen 2.5',
    paramsLabel: '7B',
    quantization: 'Q4_K_M',
    baseWeightGb: 5.0,
    kvPer4kGb: 0.7,
    polishStrength: 'Wysoka',
    useCase: 'Uniwersalny agent do codziennych zadań, JSON i wywoływania narzędzi',
    pullCommand: 'ollama pull qwen2.5:7b',
  },
  {
    id: 'bielik-11b',
    name: 'SpeakLeash/bielik-11b-v2.3-instruct',
    family: 'Bielik v2 (PL)',
    paramsLabel: '11B',
    quantization: 'Q4_K_M',
    baseWeightGb: 7.4,
    kvPer4kGb: 1.0,
    polishStrength: 'Najwyższa',
    useCase: 'Zaawansowany polski asystent osobisty, analiza dokumentów i planowanie',
    pullCommand: 'ollama pull hf.co/SpeakLeash/Bielik-11B-v2.3-Instruct-GGUF:Q4_K_M',
  },
  {
    id: 'qwen2.5-14b',
    name: 'qwen2.5:14b',
    family: 'Qwen 2.5',
    paramsLabel: '14B',
    quantization: 'Q4_K_M',
    baseWeightGb: 9.4,
    kvPer4kGb: 1.2,
    polishStrength: 'Bardzo wysoka',
    useCase: 'Głębokie rozumowanie, audyt kodu i wieloetapowe planowanie',
    pullCommand: 'ollama pull qwen2.5:14b',
  },
  {
    id: 'gemma3-27b',
    name: 'gemma3:27b',
    family: 'Gemma 3',
    paramsLabel: '27B',
    quantization: 'Q4_K_M',
    baseWeightGb: 17.5,
    kvPer4kGb: 1.8,
    polishStrength: 'Bardzo wysoka',
    useCase: 'Maksymalna jakość na kartach 24 GB+ VRAM lub z dużym RAM',
    pullCommand: 'ollama pull gemma3:27b',
  },
];

export function inferGpuVendor(renderer: string | null): GpuVendor | null {
  if (!renderer) return null;
  const r = renderer.toLowerCase();
  if (r.includes('nvidia') || r.includes('geforce') || r.includes('rtx') || r.includes('gtx')) return 'nvidia';
  if (r.includes('amd') || r.includes('radeon') || r.includes('rx ')) return 'amd';
  if (r.includes('apple') || r.includes('m1') || r.includes('m2') || r.includes('m3') || r.includes('m4')) return 'apple';
  if (r.includes('intel') || r.includes('uhd') || r.includes('iris') || r.includes('arc')) return 'intel';
  if (r.includes('swiftshader') || r.includes('llvmpipe') || r.includes('software')) return 'cpu_only';
  return null;
}

export function detectBrowserHardware(): BrowserDetectedHardware {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const scr = typeof window !== 'undefined' ? window.screen : undefined;

  let gpuRenderer: string | null = null;
  try {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      const gl =
        canvas.getContext('webgl') ||
        (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
      if (gl) {
        const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
        if (debugExt) {
          gpuRenderer = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '');
        }
      }
    }
  } catch {
    gpuRenderer = null;
  }

  const deviceMemory = nav && 'deviceMemory' in nav ? Number((nav as Navigator & { deviceMemory?: number }).deviceMemory) : NaN;
  const ua = nav?.userAgent || '';
  let osLabel = 'Nieznany system';
  if (/Windows NT 10/i.test(ua)) osLabel = 'Windows 10/11';
  else if (/Mac OS X/i.test(ua)) osLabel = 'macOS';
  else if (/Linux/i.test(ua)) osLabel = 'Linux';
  else if (/Android/i.test(ua)) osLabel = 'Android';

  let timezone = 'Europe/Warsaw';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Warsaw';
  } catch {
    timezone = 'Europe/Warsaw';
  }

  return {
    cpuThreads: nav?.hardwareConcurrency || 4,
    ramGbApprox: Number.isFinite(deviceMemory) && deviceMemory > 0 ? deviceMemory : null,
    gpuRenderer: gpuRenderer || null,
    gpuVendor: inferGpuVendor(gpuRenderer),
    screenResolution: scr ? `${scr.width}x${scr.height}` : '1920x1080',
    osLabel,
    language: nav?.language || 'pl-PL',
    timezone,
  };
}

export function getEffectiveVramBudget(profile: HardwareProfile, resourceProfile: ResourceProfile): number {
  const reserveFactor: Record<ResourceProfile, number> = {
    eco: 0.45,
    gaming: 0.25,
    recording: 0.4,
    balanced: 0.72,
    performance: 0.84,
    heavy_ai: 0.9,
  };

  if (profile.gpuVendor === 'cpu_only' || profile.vramGb <= 0) {
    return 0;
  }

  const osDisplayReserveGb = profile.vramGb >= 12 ? 1.5 : 1.0;
  const rawUsable = Math.max(0, profile.vramGb - osDisplayReserveGb);
  return Number((rawUsable * reserveFactor[resourceProfile]).toFixed(1));
}

export function getEffectiveRamBudget(profile: HardwareProfile, resourceProfile: ResourceProfile): number {
  const osReserveGb = profile.ramGb <= 16 ? 5.0 : 6.5;
  const factor: Record<ResourceProfile, number> = {
    eco: 0.4,
    gaming: 0.35,
    recording: 0.45,
    balanced: 0.7,
    performance: 0.82,
    heavy_ai: 0.88,
  };
  return Number((Math.max(2, profile.ramGb - osReserveGb) * factor[resourceProfile]).toFixed(1));
}

export function recommendLocalModels(
  profile: HardwareProfile,
  resourceProfile: ResourceProfile = 'balanced'
): ModelRecommendation[] {
  const vramBudget = getEffectiveVramBudget(profile, resourceProfile);
  const ramBudget = getEffectiveRamBudget(profile, resourceProfile);

  return LOCAL_MODEL_CATALOG.map((model) => {
    const context8kCost = model.baseWeightGb + model.kvPer4kGb * 2;
    const context4kCost = model.baseWeightGb + model.kvPer4kGb;
    const context16kCost = model.baseWeightGb + model.kvPer4kGb * 4;

    let fitStatus: ModelRecommendation['fitStatus'];
    let fitLabel: string;
    let recommendedContext = 4096;
    let gpuLayers = 'Wszystkie (100% GPU)';
    let estimatedTokPerSec = '45–80 tok/s';

    if (profile.gpuVendor === 'apple' && profile.vramGb === 0) {
      // Apple Silicon unified memory uses RAM budget directly
      if (context8kCost <= ramBudget) {
        fitStatus = 'optimal';
        fitLabel = 'Optymalny (pamięć zunifikowana)';
        recommendedContext = context16kCost <= ramBudget ? 16384 : 8192;
        gpuLayers = 'Metal GPU';
        estimatedTokPerSec = '25–55 tok/s';
      } else if (context4kCost <= ramBudget + 1.5) {
        fitStatus = 'tight';
        fitLabel = 'Na granicy RAM';
        recommendedContext = 4096;
        gpuLayers = 'Metal GPU';
        estimatedTokPerSec = '12–24 tok/s';
      } else {
        fitStatus = 'too_large';
        fitLabel = 'Za mało pamięci';
        recommendedContext = 2048;
        gpuLayers = 'Wymaga większego RAM';
        estimatedTokPerSec = '< 5 tok/s';
      }
    } else if (vramBudget > 0) {
      if (context8kCost <= vramBudget) {
        fitStatus = 'optimal';
        fitLabel = 'Pełne przyspieszenie GPU';
        recommendedContext = context16kCost <= vramBudget ? 16384 : 8192;
        gpuLayers = '100% VRAM';
        estimatedTokPerSec = model.baseWeightGb <= 5.5 ? '55–95 tok/s' : '28–55 tok/s';
      } else if (context4kCost <= vramBudget + 1.0) {
        fitStatus = 'tight';
        fitLabel = 'Mieści się na styk';
        recommendedContext = 4096;
        gpuLayers = 'VRAM (mniejszy kontekst)';
        estimatedTokPerSec = '20–38 tok/s';
      } else if (context4kCost <= vramBudget + ramBudget * 0.75) {
        fitStatus = 'cpu_offload';
        fitLabel = 'Tryb hybrydowy GPU + RAM';
        recommendedContext = 4096;
        gpuLayers = 'Część warstw w RAM';
        estimatedTokPerSec = '6–16 tok/s';
      } else {
        fitStatus = 'too_large';
        fitLabel = 'Za duże na ten zestaw';
        recommendedContext = 2048;
        gpuLayers = 'Przekracza VRAM + RAM';
        estimatedTokPerSec = '< 3 tok/s';
      }
    } else {
      // CPU only
      if (context4kCost <= ramBudget) {
        fitStatus = model.baseWeightGb <= 5.2 ? 'cpu_offload' : 'tight';
        fitLabel = 'Praca na CPU (RAM)';
        recommendedContext = 4096;
        gpuLayers = '0% (CPU)';
        estimatedTokPerSec = model.baseWeightGb <= 2.5 ? '10–22 tok/s' : '4–10 tok/s';
      } else {
        fitStatus = 'too_large';
        fitLabel = 'Za mało RAM dla CPU';
        recommendedContext = 2048;
        gpuLayers = 'Brak pamięci';
        estimatedTokPerSec = '< 2 tok/s';
      }
    }

    return {
      id: model.id,
      name: model.name,
      family: model.family,
      paramsLabel: model.paramsLabel,
      quantization: model.quantization,
      requiredVramGb: Number(context4kCost.toFixed(1)),
      recommendedContext,
      gpuLayers,
      fitStatus,
      fitLabel,
      polishStrength: model.polishStrength,
      useCase: model.useCase,
      pullCommand: model.pullCommand,
      estimatedTokPerSec,
    };
  });
}

export function pickBestModelForHardware(
  profile: HardwareProfile,
  resourceProfile: ResourceProfile = 'balanced'
): ModelRecommendation {
  const recs = recommendLocalModels(profile, resourceProfile);
  // Prefer optimal Polish-strong models first
  const optimalPolish = [...recs]
    .reverse()
    .find((m) => m.fitStatus === 'optimal' && (m.family.includes('Bielik') || m.paramsLabel !== '3B'));
  if (optimalPolish) return optimalPolish;

  const anyOptimal = [...recs].reverse().find((m) => m.fitStatus === 'optimal');
  if (anyOptimal) return anyOptimal;

  const anyTightOrHybrid = recs.find((m) => m.fitStatus === 'tight' || m.fitStatus === 'cpu_offload');
  return anyTightOrHybrid || recs[0];
}

export function buildOllamaLaunchSnippet(
  profile: HardwareProfile,
  bestModel: ModelRecommendation,
  resourceProfile: ResourceProfile
): string {
  const threads = Math.max(2, profile.cpuThreads - 2);
  const keepAlive = resourceProfile === 'gaming' || resourceProfile === 'eco' ? '2m' : '15m';
  const originHint =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'http://localhost:3000';

  const origins = Array.from(new Set([originHint, 'http://localhost:3000', 'http://127.0.0.1:3000'])).join(',');

  if (profile.os.toLowerCase().includes('windows')) {
    return [
      '# PowerShell (Windows) — uruchomienie lokalnego serwera Ollama dla ITACHI',
      `$env:OLLAMA_ORIGINS="${origins}"`,
      `$env:OLLAMA_NUM_PARALLEL="1"`,
      `$env:OLLAMA_KEEP_ALIVE="${keepAlive}"`,
      `# Rekomendowany model dla ${profile.gpuModel} (${profile.vramGb} GB VRAM, ${profile.ramGb} GB RAM):`,
      bestModel.pullCommand,
      `# Test kontekstu (${bestModel.recommendedContext} tokenów, wątki CPU: ${threads}):`,
      `ollama run ${bestModel.name}`,
    ].join('\n');
  }

  return [
    '# Linux / macOS — uruchomienie lokalnego serwera Ollama dla ITACHI',
    `export OLLAMA_ORIGINS="${origins}"`,
    'export OLLAMA_NUM_PARALLEL=1',
    `export OLLAMA_KEEP_ALIVE="${keepAlive}"`,
    bestModel.pullCommand,
    `ollama run ${bestModel.name}`,
  ].join('\n');
}

export function buildStrataLaunchSnippet(
  profile: HardwareProfile,
  bestModel: ModelRecommendation,
  resourceProfile: ResourceProfile
): string {
  const modeHint =
    resourceProfile === 'gaming' || resourceProfile === 'eco'
      ? 'Ogranicz równoległe obciążenie, aby nie zabierać VRAM grom i nagrywaniu.'
      : 'Strata dzieli ekspertów MoE między GPU, RAM oraz szybki dysk NVMe/SSD.';

  const strataModelName = bestModel.family.includes('Strata')
    ? bestModel.name
    : 'Qwen/Qwen4-35B-A3B';

  if (profile.os.toLowerCase().includes('windows')) {
    return [
      '# PowerShell (Windows 11) — lokalny serwer Strata dla ITACHI',
      `# ${modeHint}`,
      `# Zestaw docelowy: ${profile.gpuModel} (${profile.vramGb} GB VRAM, ${profile.ramGb} GB RAM)`,
      '# Twój aktywny adres API Strata:',
      '# http://127.0.0.1:47831/v1   (lub tryb CLI: strata launch --port 8080)',
      `# Aktywny model: ${strataModelName}`,
    ].join('\n');
  }

  return [
    '# Linux / macOS — lokalny serwer Strata dla ITACHI',
    `# ${modeHint}`,
    'strata launch --port 47831',
    '# Endpoint API zgodny z OpenAI: http://127.0.0.1:47831/v1',
    `# Aktywny model: ${strataModelName}`,
  ].join('\n');
}

export function buildResourceAdvice(profile: HardwareProfile, resourceProfile: ResourceProfile): string[] {
  const notes: string[] = [];

  if (profile.ramGb <= 16) {
    notes.push(
      'Przy 16 GB RAM w trybie hybrydowym Strata (GPU + RAM + SSD) zamknij zbędne karty przeglądarki i ciężkie edytory przed ładowaniem dużego modelu MoE.'
    );
  }
  if (profile.cpuThreads <= 8) {
    notes.push(
      'Twój procesor ma 8 wątków — zostaw zapas dla systemu Windows i nagrywania ekranu podczas pracy agenta.'
    );
  }
  if (profile.vramGb >= 16) {
    notes.push(
      '16 GB VRAM to świetna baza dla silnika Strata — gorący zestaw ekspertów MoE mieści się na karcie graficznej, a reszta strumieniuje się z RAM/NVMe.'
    );
  } else if (profile.vramGb >= 8) {
    notes.push(
      'Przy 8–12 GB VRAM Strata potrafi uruchomić większe modele MoE dzięki dynamicznemu cache ekspertów w pamięci RAM i na SSD.'
    );
  } else {
    notes.push(
      'Bez dedykowanego VRAM postaw na lżejsze modele 3B–7B oraz tryb szybki bez ciągłego ładowania dużych wag.'
    );
  }
  if (profile.storageKind === 'hdd' || profile.storageKind === 'mixed') {
    notes.push(
      'Pliki modeli dla Strata trzymaj wyłącznie na najszybszym dysku NVMe/SSD — HDD mocno spowalnia ładowanie ekspertów.'
    );
  }
  if (resourceProfile === 'gaming' || resourceProfile === 'recording') {
    notes.push(
      'W aktywnym profilu zasobów bufor VRAM dla AI jest celowo ograniczony, aby nie obniżać płynności gier i nagrywania.'
    );
  }

  return notes;
}
