import { useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type {
  BrowserDetectedHardware,
  GpuVendor,
  HardwareProfile,
  ModelRecommendation,
  ResourceProfile,
  StorageKind,
} from '../types/itachi';
import {
  buildOllamaLaunchSnippet,
  buildResourceAdvice,
  buildStrataLaunchSnippet,
  detectBrowserHardware,
  getEffectiveRamBudget,
  getEffectiveVramBudget,
  HARDWARE_PRESETS,
  pickBestModelForHardware,
  recommendLocalModels,
} from '../utils/hardware';

interface HardwareViewProps {
  hardware: HardwareProfile;
  onUpdateHardware: (next: HardwareProfile) => void;
  resourceProfile: ResourceProfile;
  onChangeResourceProfile: (profile: ResourceProfile) => void;
  onApplyModelToAgent: (modelName: string, contextSize: number) => void;
}

const RESOURCE_OPTIONS: Array<{ id: ResourceProfile; label: string }> = [
  { id: 'eco', label: 'Oszczędny' },
  { id: 'balanced', label: 'Zrównoważony' },
  { id: 'performance', label: 'Wydajność' },
  { id: 'gaming', label: 'Gry' },
  { id: 'recording', label: 'Nagrywanie' },
  { id: 'heavy_ai', label: 'Ciężkie AI' },
];

const FIT_COLORS: Record<ModelRecommendation['fitStatus'], string> = {
  optimal: 'text-emerald-400',
  tight: 'text-amber-400',
  cpu_offload: 'text-sky-400',
  too_large: 'text-red-400',
};

export function HardwareView({
  hardware,
  onUpdateHardware,
  resourceProfile,
  onChangeResourceProfile,
  onApplyModelToAgent,
}: HardwareViewProps) {
  const [detected, setDetected] = useState<BrowserDetectedHardware | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const recommendations = recommendLocalModels(hardware, resourceProfile);
  const bestModel = pickBestModelForHardware(hardware, resourceProfile);
  const vramBudget = getEffectiveVramBudget(hardware, resourceProfile);
  const ramBudget = getEffectiveRamBudget(hardware, resourceProfile);
  const adviceList = buildResourceAdvice(hardware, resourceProfile);
  const strataSnippet = buildStrataLaunchSnippet(hardware, bestModel, resourceProfile);
  const launchSnippet = buildOllamaLaunchSnippet(hardware, bestModel, resourceProfile);

  const handleDetectFromBrowser = () => {
    const info = detectBrowserHardware();
    setDetected(info);
    onUpdateHardware({
      ...hardware,
      cpuThreads: info.cpuThreads || hardware.cpuThreads,
      ramGb: info.ramGbApprox && info.ramGbApprox >= 4 ? Math.max(hardware.ramGb, info.ramGbApprox) : hardware.ramGb,
      gpuVendor: info.gpuVendor || hardware.gpuVendor,
      gpuModel:
        info.gpuRenderer && !info.gpuRenderer.toLowerCase().includes('swiftshader')
          ? info.gpuRenderer
          : hardware.gpuModel,
      displayResolution: info.screenResolution || hardware.displayResolution,
      os: info.osLabel !== 'Nieznany system' ? info.osLabel : hardware.os,
      detectedNote: `Odczytano z przeglądarki (${info.cpuThreads} wątków, ekran ${info.screenResolution}). Pamięć VRAM i dokładny model CPU uzupełnij ręcznie, ponieważ przeglądarki ukrywają te dane ze względów prywatności.`,
    });
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-[#f1f5f9]">
            Podzespoły komputera i dobór modelu AI
          </h1>
          <p className="text-sm text-[#94a3b8] max-w-3xl">
            Ustaw rzeczywistą specyfikację swojego PC, aby ITACHI dokładnie obliczył budżet pamięci VRAM/RAM i dobrał najlepszy polski model działający lokalnie.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDetectFromBrowser}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#2e3c4f] text-sm font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          Wykryj z przeglądarki
        </button>
      </header>

      {detected && (
        <div className="p-4 rounded-xl bg-[#111720] border border-sky-900/60 text-xs text-[#cbd5e1] space-y-1">
          <p className="font-medium text-sky-300">Odczytano podstawowe parametry środowiska</p>
          <p>
            System: {detected.osLabel} · Wątki CPU: <span className="font-mono tabular-nums">{detected.cpuThreads}</span> · RAM (przybliżony limit przeglądarki):{' '}
            <span className="font-mono tabular-nums">{detected.ramGbApprox ? `${detected.ramGbApprox} GB` : 'ukryty'}</span> · Ekran: <span className="font-mono tabular-nums">{detected.screenResolution}</span>
            {detected.gpuRenderer ? ` · Renderer: ${detected.gpuRenderer}` : ''}
          </p>
          <p className="text-[#94a3b8]">
            Ze względów bezpieczeństwa przeglądarka nie widzi dokładnej ilości VRAM — wpisz ją poniżej ręcznie.
          </p>
        </div>
      )}

      {/* Quick presets */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#e2e8f0]">Szybkie profile sprzętowe</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {HARDWARE_PRESETS.map((preset) => {
            const isSelected =
              hardware.gpuModel === preset.profile.gpuModel &&
              hardware.vramGb === preset.profile.vramGb &&
              hardware.ramGb === preset.profile.ramGb;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onUpdateHardware({ ...preset.profile })}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#172130] border-sky-500/70 text-[#f1f5f9]'
                    : 'bg-[#111720] border-[#212b38] text-[#cbd5e1] hover:border-[#2e3c4f]'
                }`}
              >
                <p className="text-xs font-semibold">{preset.label}</p>
                <p className="text-xs text-[#94a3b8] mt-1 font-mono tabular-nums">
                  {preset.profile.vramGb > 0 ? `${preset.profile.vramGb} GB VRAM` : 'CPU'} · {preset.profile.ramGb} GB RAM
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Editable form + live budget */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-[#f1f5f9]">Twoje rzeczywiste podzespoły</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="hw-cpu" className="block text-xs font-medium text-[#cbd5e1]">
                Procesor (CPU)
              </label>
              <input
                id="hw-cpu"
                type="text"
                value={hardware.cpuModel}
                onChange={(e) => onUpdateHardware({ ...hardware, cpuModel: e.target.value })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="hw-threads" className="block text-xs font-medium text-[#cbd5e1]">
                Liczba wątków CPU
              </label>
              <input
                id="hw-threads"
                type="number"
                min={1}
                max={256}
                value={hardware.cpuThreads}
                onChange={(e) =>
                  onUpdateHardware({ ...hardware, cpuThreads: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono tabular-nums text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="hw-gpu-vendor" className="block text-xs font-medium text-[#cbd5e1]">
                Rodzaj karty graficznej
              </label>
              <select
                id="hw-gpu-vendor"
                value={hardware.gpuVendor}
                onChange={(e) => {
                  const vendor = e.target.value as GpuVendor;
                  onUpdateHardware({
                    ...hardware,
                    gpuVendor: vendor,
                    vramGb: vendor === 'cpu_only' ? 0 : hardware.vramGb || 8,
                  });
                }}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              >
                <option value="nvidia">NVIDIA (CUDA)</option>
                <option value="amd">AMD (ROCm / Vulkan)</option>
                <option value="intel">Intel Arc / UHD</option>
                <option value="apple">Apple Silicon (pamięć zunifikowana)</option>
                <option value="cpu_only">Brak dedykowanego GPU (tylko CPU)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="hw-gpu" className="block text-xs font-medium text-[#cbd5e1]">
                Model karty graficznej (GPU)
              </label>
              <input
                id="hw-gpu"
                type="text"
                value={hardware.gpuModel}
                onChange={(e) => onUpdateHardware({ ...hardware, gpuModel: e.target.value })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="hw-vram" className="block text-xs font-medium text-[#cbd5e1]">
                Pamięć VRAM karty (GB)
              </label>
              <input
                id="hw-vram"
                type="number"
                min={0}
                max={192}
                value={hardware.vramGb}
                disabled={hardware.gpuVendor === 'cpu_only'}
                onChange={(e) =>
                  onUpdateHardware({ ...hardware, vramGb: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono tabular-nums text-[#f1f5f9] disabled:opacity-50 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="hw-ram" className="block text-xs font-medium text-[#cbd5e1]">
                Pamięć systemowa RAM (GB)
              </label>
              <input
                id="hw-ram"
                type="number"
                min={4}
                max={512}
                value={hardware.ramGb}
                onChange={(e) =>
                  onUpdateHardware({ ...hardware, ramGb: Math.max(4, Number(e.target.value) || 8) })
                }
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono tabular-nums text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="hw-storage" className="block text-xs font-medium text-[#cbd5e1]">
                Typ dysku na modele AI
              </label>
              <select
                id="hw-storage"
                value={hardware.storageKind}
                onChange={(e) => onUpdateHardware({ ...hardware, storageKind: e.target.value as StorageKind })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              >
                <option value="nvme">NVMe SSD</option>
                <option value="ssd">SATA SSD</option>
                <option value="mixed">Mieszany (NVMe + SSD + HDD)</option>
                <option value="hdd">HDD</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="hw-os" className="block text-xs font-medium text-[#cbd5e1]">
                System operacyjny
              </label>
              <input
                id="hw-os"
                type="text"
                value={hardware.os}
                onChange={(e) => onUpdateHardware({ ...hardware, os: e.target.value })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#212b38]">
            <p className="text-xs font-medium text-[#cbd5e1]">Profil obciążenia zasobów</p>
            <div className="flex flex-wrap gap-1.5">
              {RESOURCE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeResourceProfile(opt.id)}
                  aria-pressed={resourceProfile === opt.id}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    resourceProfile === opt.id
                      ? 'bg-[#1a2433] border-sky-500/70 text-[#f1f5f9]'
                      : 'bg-[#0b0f14] border-[#212b38] text-[#94a3b8] hover:text-[#f1f5f9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Budget & top recommendation */}
        <div className="xl:col-span-5 bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <p className="text-xs text-[#64748b]">Najlepszy model dla Twojego zestawu</p>
            <h2 className="text-xl font-bold text-[#f1f5f9]">{bestModel.family}</h2>
            <p className="text-xs font-mono text-sky-400 break-all">{bestModel.name}</p>
          </div>

          <div className="grid grid-cols-2 gap-4 py-4 border-y border-[#212b38]">
            <div>
              <p className="text-xs text-[#64748b]">Bezpieczny budżet VRAM</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#f1f5f9] mt-0.5">
                {vramBudget} GB
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748b]">Bezpieczny budżet RAM</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#f1f5f9] mt-0.5">
                {ramBudget} GB
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748b]">Zalecany kontekst</p>
              <p className="text-sm font-mono tabular-nums text-[#e2e8f0] mt-0.5">
                {bestModel.recommendedContext} tokenów
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748b]">Szacowana prędkość</p>
              <p className="text-sm font-mono tabular-nums text-[#e2e8f0] mt-0.5">
                {bestModel.estimatedTokPerSec}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onApplyModelToAgent(bestModel.name, bestModel.recommendedContext)}
            className="w-full px-4 py-2.5 rounded-lg bg-sky-500 text-[#07111a] text-sm font-semibold hover:bg-sky-400 transition-colors cursor-pointer"
          >
            Ustaw ten model w Agencie lokalnym
          </button>

          <ul className="space-y-2 text-xs text-[#94a3b8]">
            {adviceList.map((note, idx) => (
              <li key={idx} className="leading-relaxed">
                • {note}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Model compatibility matrix */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-[#f1f5f9]">
          Dopasowanie popularnych modeli lokalnych
        </h2>
        <div className="overflow-x-auto border border-[#212b38] rounded-xl bg-[#111720]">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#212b38] text-xs text-[#64748b]">
                <th className="py-3 px-4 font-medium">Model</th>
                <th className="py-3 px-4 font-medium">Język polski</th>
                <th className="py-3 px-4 font-medium text-right">Pamięć (4k ctx)</th>
                <th className="py-3 px-4 font-medium">Ocena dopasowania</th>
                <th className="py-3 px-4 font-medium text-right">Akcja</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#212b38]">
              {recommendations.map((rec) => (
                <tr key={rec.id} className="hover:bg-[#151d28] transition-colors">
                  <td className="py-3.5 px-4">
                    <p className="font-medium text-[#f1f5f9]">{rec.family} · {rec.paramsLabel}</p>
                    <p className="text-xs text-[#94a3b8] mt-0.5">{rec.useCase}</p>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#cbd5e1] whitespace-nowrap">
                    {rec.polishStrength}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#e2e8f0] whitespace-nowrap">
                    {rec.requiredVramGb} GB
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <p className={`text-xs font-medium ${FIT_COLORS[rec.fitStatus]}`}>{rec.fitLabel}</p>
                    <p className="text-xs text-[#64748b] font-mono tabular-nums">{rec.estimatedTokPerSec}</p>
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onApplyModelToAgent(rec.name, rec.recommendedContext)}
                      className="px-3 py-1.5 rounded-md border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#1a2433] transition-colors cursor-pointer"
                    >
                      Wybierz
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Strata Launch snippet */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#f1f5f9]">Uruchomienie lokalnego silnika Strata</h2>
            <p className="text-xs text-[#94a3b8]">
              Twój domyślny silnik: dzieli modele MoE między GPU, RAM oraz szybki NVMe/SSD i udostępnia API zgodne z OpenAI (/v1).
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(strataSnippet, 'strata')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedKey === 'strata' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === 'strata' ? 'Skopiowano' : 'Kopiuj Strata'}
          </button>
        </div>
        <pre className="p-4 rounded-lg bg-[#0b0f14] border border-[#212b38] text-xs text-[#cbd5e1] overflow-x-auto leading-relaxed">
          <code>{strataSnippet}</code>
        </pre>
      </section>

      {/* Ollama alternative snippet */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#f1f5f9]">Alternatywa: polecenia dla Ollama</h2>
            <p className="text-xs text-[#94a3b8]">
              Jeśli chcesz dodatkowo uruchomić klasyczny model gęsty (np. Bielik PL), skorzystaj z gotowej konfiguracji poniżej.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(launchSnippet, 'snippet')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedKey === 'snippet' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === 'snippet' ? 'Skopiowano' : 'Kopiuj Ollama'}
          </button>
        </div>
        <pre className="p-4 rounded-lg bg-[#0b0f14] border border-[#212b38] text-xs text-[#cbd5e1] overflow-x-auto leading-relaxed">
          <code>{launchSnippet}</code>
        </pre>
      </section>
    </div>
  );
}
