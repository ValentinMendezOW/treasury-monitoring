const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "/api").replace(/\/$/, "");

function makeUrl(path: string): string {
  return `${API_BASE}${path}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function isRetriableStatus(status: number): boolean {
  return [408, 425, 429, 500, 502, 503, 504].includes(status);
}

export async function apiGet<T>(path: string): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(makeUrl(path));
      if (response.ok) {
        return (await response.json()) as T;
      }
      if (!isRetriableStatus(response.status) || attempt === 2) {
        throw new Error(`GET ${path} failed: ${response.status}`);
      }
      await delay(350 * (attempt + 1));
    } catch (err) {
      lastError = err instanceof Error ? err : new Error("Network error");
      if (attempt === 2) {
        throw lastError;
      }
      await delay(350 * (attempt + 1));
    }
  }
  throw lastError ?? new Error(`GET ${path} failed`);
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(makeUrl(path), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        return (await response.json()) as T;
      }
      const msg = await response.text();
      if (!isRetriableStatus(response.status) || attempt === 2) {
        throw new Error(`POST ${path} failed: ${response.status} ${msg}`);
      }
      await delay(350 * (attempt + 1));
    } catch (err) {
      lastError = err instanceof Error ? err : new Error("Network error");
      if (attempt === 2) {
        throw lastError;
      }
      await delay(350 * (attempt + 1));
    }
  }
  throw lastError ?? new Error(`POST ${path} failed`);
}

export { API_BASE };
