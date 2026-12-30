import type { WebSearchResult } from './webSafety';

export interface WebSearchResponse {
  query: string;
  provider: string;
  results: WebSearchResult[];
  error?: string;
  message?: string;
}

export interface WebFetchResponse {
  url: string;
  domain: string;
  title: string;
  contentType: string;
  text: string;
  truncated: boolean;
  error?: string;
  message?: string;
}

export async function searchWebOnline(
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResponse> {
  const response = await fetch('/api/web/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as Partial<WebSearchResponse>;
  if (!response.ok) {
    throw new Error(data.message || 'Nie udało się wyszukać informacji w internecie.');
  }
  return {
    query: data.query || query,
    provider: data.provider || 'duckduckgo',
    results: Array.isArray(data.results) ? data.results : [],
  };
}

export async function fetchWebPageOnline(
  url: string,
  signal?: AbortSignal
): Promise<WebFetchResponse> {
  const response = await fetch('/api/web/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as Partial<WebFetchResponse>;
  if (!response.ok) {
    throw new Error(data.message || 'Nie udało się pobrać zawartości wskazanej strony.');
  }
  return {
    url: data.url || url,
    domain: data.domain || '',
    title: data.title || url,
    contentType: data.contentType || 'text/html',
    text: data.text || '',
    truncated: Boolean(data.truncated),
  };
}
