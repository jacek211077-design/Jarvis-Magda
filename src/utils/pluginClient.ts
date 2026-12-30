import type { InstalledPlugin, PluginLiveSnapshot } from './plugins';

export async function fetchExternalPluginSnapshot(
  plugin: InstalledPlugin,
  sessionBearerToken?: string
): Promise<PluginLiveSnapshot> {
  if (!plugin.endpointUrl) {
    return {
      pluginId: plugin.id,
      status: 'error',
      error: 'Wtyczka nie ma skonfigurowanego adresu URL.',
    };
  }

  const res = await fetch('/api/plugins/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: plugin.endpointUrl,
      method: plugin.httpMethod || 'GET',
      body: plugin.requestBody || '',
      bearerToken: sessionBearerToken || '',
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    message?: string;
    text?: string;
    domain?: string;
    statusCode?: number;
    latencyMs?: number;
    url?: string;
  };

  if (!res.ok) {
    return {
      pluginId: plugin.id,
      status: 'error',
      error: payload.message || `Błąd HTTP ${res.status} podczas pobierania danych wtyczki.`,
    };
  }

  const fetchedAt = new Intl.DateTimeFormat('pl-PL', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  return {
    pluginId: plugin.id,
    status: 'ok',
    fetchedAt,
    summaryText: payload.text || '(Pusta odpowiedź z zewnętrznego endpointu)',
    items: [
      {
        id: `${plugin.id}-res`,
        title: `${payload.domain || plugin.name} · HTTP ${payload.statusCode || 200}`,
        subtitle: (payload.text || '').slice(0, 260),
        meta: payload.latencyMs ? `${payload.latencyMs} ms` : undefined,
        url: payload.url,
      },
    ],
  };
}
