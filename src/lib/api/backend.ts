/**
 * skymail-backend, called from this server only (SkyMail is a BFF): the
 * session's access token goes as the bearer, the browser never sees it.
 * Pure enough to test: the base URL, the token and fetch are passed in.
 */

/** Why a call did not answer with data. */
export type BackendFailure = "unauthorized" | "forbidden" | "notFound" | "unavailable";

export type BackendResult<T> = { ok: true; data: T } | { ok: false; failure: BackendFailure; status: number };

/** How long a call may take before the page says the service is unavailable. */
export const BACKEND_TIMEOUT_MS = 10_000;

/**
 * A GET of `path`; with a `body`, a POST of it as JSON, or a PUT when
 * `method` says so (a change of state is never a GET: SPEC §6.6).
 */
export async function callBackend<T>(
  base: string,
  path: string,
  accessToken: string | undefined,
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
  body?: unknown,
  method: "POST" | "PUT" = "POST",
): Promise<BackendResult<T>> {
  if (!accessToken) return { ok: false, failure: "unauthorized", status: 401 };
  let response: Response;
  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}`, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    response = await fetchImpl(`${base}${path}`, {
      method: body === undefined ? "GET" : method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, failure: "unavailable", status: 0 };
  }
  if (response.status === 401) return { ok: false, failure: "unauthorized", status: 401 };
  if (response.status === 403) return { ok: false, failure: "forbidden", status: 403 };
  if (response.status === 404) return { ok: false, failure: "notFound", status: 404 };
  if (!response.ok) return { ok: false, failure: "unavailable", status: response.status };
  try {
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return { ok: false, failure: "unavailable", status: response.status };
  }
}

/** GET /v1/me: who skymail-backend says the caller is. */
export type Me = { sub: string; name?: string; roles: string[] };

/**
 * A row of GET /v1/addresses and the answer of GET /v1/me/address (the
 * caller's pending or active address; 404 `address.not_assigned` when none).
 */
export type AddressRow = { address: string; owner_sub: string | null; state: string };
