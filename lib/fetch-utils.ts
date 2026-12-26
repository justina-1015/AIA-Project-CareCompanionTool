/**
 * Fetch wrapper with AbortController timeout and safe JSON parsing
 * so slow mobile 4G networks never hang spinners indefinitely.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 20_000
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function parseJsonSafe<T>(res: Response): Promise<Partial<T>> {
  try {
    const raw: unknown = await res.json();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as Partial<T>;
    }
    return {};
  } catch {
    return {};
  }
}

export function isAbortOrTimeoutError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}
