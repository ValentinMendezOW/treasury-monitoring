const API_BASE = (import.meta.env.PROD ? "/api" : (import.meta.env.VITE_API_BASE_URL ?? "/api")).replace(/\/$/, "");

function makeUrl(path: string): string {
  return `${API_BASE}${path}`;
}

type RequestOptions = {
  retries?: number;
  timeoutMs?: number;
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function isRetriableStatus(status: number): boolean {
  return [408, 425, 429, 500, 502, 503, 504].includes(status);
}

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

function timeoutError(path: string, timeoutMs: number): Error {
  return new Error(`Request ${path} timed out after ${Math.round(timeoutMs / 1000)}s`);
}

export async function apiGet<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const retries = Math.max(1, options.retries ?? 3);
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 25000);
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const response = await fetchWithTimeout(makeUrl(path), {}, timeoutMs);
      if (response.ok) {
        return (await response.json()) as T;
      }
      if (!isRetriableStatus(response.status) || attempt === retries - 1) {
        throw new Error(`GET ${path} failed: ${response.status}`);
      }
      await delay(350 * (attempt + 1));
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        lastError = timeoutError(path, timeoutMs);
      } else {
        lastError = err instanceof Error ? err : new Error("Network error");
      }
      if (attempt === retries - 1) {
        throw lastError;
      }
      await delay(350 * (attempt + 1));
    }
  }
  throw lastError ?? new Error(`GET ${path} failed`);
}

export async function apiPost<T>(path: string, body: unknown, options: RequestOptions = {}): Promise<T> {
  const retries = Math.max(1, options.retries ?? 3);
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 30000);
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        makeUrl(path),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
        timeoutMs,
      );
      if (response.ok) {
        return (await response.json()) as T;
      }
      const msg = await response.text();
      if (!isRetriableStatus(response.status) || attempt === retries - 1) {
        throw new Error(`POST ${path} failed: ${response.status} ${msg}`);
      }
      await delay(350 * (attempt + 1));
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        lastError = timeoutError(path, timeoutMs);
      } else {
        lastError = err instanceof Error ? err : new Error("Network error");
      }
      if (attempt === retries - 1) {
        throw lastError;
      }
      await delay(350 * (attempt + 1));
    }
  }
  throw lastError ?? new Error(`POST ${path} failed`);
}

export async function apiDelete<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const retries = Math.max(1, options.retries ?? 3);
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 30000);
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        makeUrl(path),
        {
          method: "DELETE",
        },
        timeoutMs,
      );
      if (response.ok) {
        return (await response.json()) as T;
      }
      const msg = await response.text();
      if (!isRetriableStatus(response.status) || attempt === retries - 1) {
        throw new Error(`DELETE ${path} failed: ${response.status} ${msg}`);
      }
      await delay(350 * (attempt + 1));
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        lastError = timeoutError(path, timeoutMs);
      } else {
        lastError = err instanceof Error ? err : new Error("Network error");
      }
      if (attempt === retries - 1) {
        throw lastError;
      }
      await delay(350 * (attempt + 1));
    }
  }
  throw lastError ?? new Error(`DELETE ${path} failed`);
}

export { API_BASE };
