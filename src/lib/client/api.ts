// Browser-side fetch helper for our own /api routes.
// Errors carry the friendly Korean message the route returned, so the UI can show it as-is.

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

export async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    // no-store: the CDN answers with a bare "Cache-Control: public", which some browsers (Safari)
    // keep and replay after the app is closed and reopened — old times shown as new.
    res = await fetch(url, { signal, cache: "no-store" });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError("NETWORK", "인터넷 연결을 확인해 주세요.", 0);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(body?.error?.code ?? "UPSTREAM", body?.error?.message ?? "정보를 불러오지 못했어요.", res.status);
  }
  return body as T;
}
