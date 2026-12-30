import type {
  McpServerConfig,
  McpServerRuntimeState,
  McpToolDefinition,
} from './mcp';

interface JsonRpcResponseEnvelope {
  jsonrpc?: string;
  id?: number | string | null;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string; data?: unknown };
}

function nowTimeLabel(): string {
  return new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date());
}

function parseSseOrJsonRpc(rawText: string, contentType: string): JsonRpcResponseEnvelope | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const dataLines: string[] = [];
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith('data:')) {
        const piece = line.slice(5).trim();
        if (piece && piece !== '[DONE]') {
          dataLines.push(piece);
        }
      }
    }
    // Walk from last event backwards to find the JSON-RPC response payload
    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(dataLines[i]) as JsonRpcResponseEnvelope;
        if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) {
          return parsed;
        }
      } catch {
        // Ignore non-JSON SSE chunks
      }
    }
    if (dataLines.length > 0) {
      try {
        return JSON.parse(dataLines.join('')) as JsonRpcResponseEnvelope;
      } catch {
        return null;
      }
    }
    return null;
  }

  try {
    return JSON.parse(trimmed) as JsonRpcResponseEnvelope;
  } catch {
    return null;
  }
}

async function sendMcpRpc(params: {
  server: McpServerConfig;
  method: string;
  rpcParams?: Record<string, unknown>;
  isNotification?: boolean;
  sessionBearerToken?: string;
  sessionId?: string;
  signal?: AbortSignal;
}): Promise<{ rpc: JsonRpcResponseEnvelope | null; sessionId?: string; latencyMs: number }> {
  const { server, method, rpcParams, isNotification, sessionBearerToken, sessionId, signal } = params;
  const rpcPayload: Record<string, unknown> = {
    jsonrpc: '2.0',
    method,
  };
  if (!isNotification) {
    rpcPayload.id = Date.now() + Math.floor(Math.random() * 1000);
  }
  if (rpcParams !== undefined) {
    rpcPayload.params = rpcParams;
  }

  const startedAt = performance.now();

  if (server.transport === 'remote_https') {
    const res = await fetch('/api/mcp/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        url: server.endpointUrl,
        payload: rpcPayload,
        sessionId: sessionId || '',
        bearerToken: sessionBearerToken || '',
      }),
    });

    const body = (await res.json().catch(() => ({}))) as {
      message?: string;
      sessionId?: string;
      rpc?: JsonRpcResponseEnvelope | null;
      latencyMs?: number;
    };

    if (!res.ok) {
      throw new Error(body.message || `Błąd serwera proxy MCP (HTTP ${res.status}).`);
    }

    return {
      rpc: body.rpc ?? null,
      sessionId: body.sessionId || sessionId,
      latencyMs: body.latencyMs ?? Math.round(performance.now() - startedAt),
    };
  }

  // Local HTTP or stdio-to-HTTP bridge running directly on the user's PC (127.0.0.1 / localhost)
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (sessionId) {
    headers['Mcp-Session-Id'] = sessionId;
  }
  if (sessionBearerToken?.trim()) {
    const cleanToken = sessionBearerToken.trim();
    headers.Authorization = cleanToken.toLowerCase().startsWith('bearer ')
      ? cleanToken
      : `Bearer ${cleanToken}`;
  }

  let response: Response;
  try {
    response = await fetch(server.endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(rpcPayload),
      signal: signal || AbortSignal.timeout(8000),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const isHttpTarget = server.endpointUrl.startsWith('http://');
    if (isHttpsPage && isHttpTarget) {
      throw new Error(
        `Nie można połączyć z lokalnym mostkiem MCP (${server.endpointUrl}) z poziomu strony HTTPS. Uruchom panel lokalnie na PC (http://localhost:3000) oraz włącz mostek MCP.`
      );
    }
    throw new Error(
      `Brak odpowiedzi od serwera MCP pod adresem ${server.endpointUrl}. Upewnij się, że Blender / Godot oraz mostek HTTP MCP są uruchomione.`
    );
  }

  const nextSessionId = response.headers.get('mcp-session-id') || sessionId;
  if (!response.ok) {
    throw new Error(`Serwer MCP zwrócił kod HTTP ${response.status}.`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  const rpc = parseSseOrJsonRpc(rawText, contentType);

  return {
    rpc,
    sessionId: nextSessionId,
    latencyMs: Math.round(performance.now() - startedAt),
  };
}

export async function connectAndDiscoverMcpServer(
  server: McpServerConfig,
  sessionBearerToken?: string
): Promise<McpServerRuntimeState> {
  try {
    const initRes = await sendMcpRpc({
      server,
      method: 'initialize',
      rpcParams: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'MAGDA-MCP-Client', version: '1.0.0' },
      },
      sessionBearerToken,
    });

    if (initRes.rpc?.error) {
      return {
        serverId: server.id,
        status: 'error',
        lastCheckedAt: nowTimeLabel(),
        error: initRes.rpc.error.message || 'Błąd inicjalizacji protokołu MCP.',
      };
    }

    const sessionId = initRes.sessionId;
    const result = (initRes.rpc?.result || {}) as {
      protocolVersion?: string;
      serverInfo?: { name?: string; version?: string };
    };

    // Best-effort MCP notifications/initialized notification
    await sendMcpRpc({
      server,
      method: 'notifications/initialized',
      isNotification: true,
      sessionBearerToken,
      sessionId,
    }).catch(() => {});

    const listRes = await sendMcpRpc({
      server,
      method: 'tools/list',
      rpcParams: {},
      sessionBearerToken,
      sessionId,
    });

    if (listRes.rpc?.error) {
      return {
        serverId: server.id,
        status: 'error',
        lastCheckedAt: nowTimeLabel(),
        error: listRes.rpc.error.message || 'Połączono, ale serwer nie zwrócił listy narzędzi (tools/list).',
      };
    }

    const rawTools = Array.isArray(listRes.rpc?.result?.tools)
      ? (listRes.rpc?.result?.tools as Array<{
          name?: unknown;
          description?: unknown;
          inputSchema?: unknown;
        }>)
      : [];

    const discoveredTools: McpToolDefinition[] = rawTools
      .filter((t) => typeof t?.name === 'string' && t.name.trim().length > 0)
      .map((t) => ({
        name: String(t.name).trim(),
        description: typeof t.description === 'string' ? t.description.trim() : undefined,
        inputSchema:
          t.inputSchema && typeof t.inputSchema === 'object'
            ? (t.inputSchema as Record<string, unknown>)
            : undefined,
      }));

    return {
      serverId: server.id,
      status: 'connected',
      protocolVersion: result.protocolVersion || '2025-03-26',
      serverInfo: result.serverInfo,
      sessionId: listRes.sessionId || sessionId,
      discoveredTools,
      lastCheckedAt: nowTimeLabel(),
      latencyMs: initRes.latencyMs + listRes.latencyMs,
    };
  } catch (err) {
    return {
      serverId: server.id,
      status: 'error',
      lastCheckedAt: nowTimeLabel(),
      error: err instanceof Error ? err.message : 'Nie udało się połączyć z serwerem MCP.',
    };
  }
}

export async function callMcpServerTool(params: {
  server: McpServerConfig;
  toolName: string;
  argumentsObj: Record<string, unknown>;
  sessionBearerToken?: string;
  sessionId?: string;
  signal?: AbortSignal;
}): Promise<{ text: string; isError: boolean; sessionId?: string; ranAt: string }> {
  const { server, toolName, argumentsObj, sessionBearerToken, sessionId, signal } = params;
  const res = await sendMcpRpc({
    server,
    method: 'tools/call',
    rpcParams: {
      name: toolName,
      arguments: argumentsObj,
    },
    sessionBearerToken,
    sessionId,
    signal,
  });

  if (res.rpc?.error) {
    return {
      text: `Błąd MCP (${res.rpc.error.code ?? 'RPC'}): ${res.rpc.error.message || 'Nieznany błąd narzędzia.'}`,
      isError: true,
      sessionId: res.sessionId,
      ranAt: nowTimeLabel(),
    };
  }

  const result = (res.rpc?.result || {}) as {
    isError?: boolean;
    content?: Array<{ type?: string; text?: string; mimeType?: string }>;
  };

  if (Array.isArray(result.content) && result.content.length > 0) {
    const parts = result.content.map((item) => {
      if (item.type === 'text' && typeof item.text === 'string') return item.text;
      return JSON.stringify(item);
    });
    return {
      text: parts.join('\n').slice(0, 6000),
      isError: Boolean(result.isError),
      sessionId: res.sessionId,
      ranAt: nowTimeLabel(),
    };
  }

  return {
    text: JSON.stringify(result, null, 2).slice(0, 6000),
    isError: Boolean(result.isError),
    sessionId: res.sessionId,
    ranAt: nowTimeLabel(),
  };
}
