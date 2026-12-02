function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function unwrapPayload<T>(payload: unknown): T {
  if (!isObject(payload)) return payload as T;
  // The backend may wrap successful responses depending on the endpoint.
  if ("data" in payload) return payload.data as T;
  if ("result" in payload) return payload.result as T;
  return payload as T;
}

function readErrorMessage(payload: unknown): string | null {
  if (!isObject(payload)) return null;

  if (typeof payload.message === "string") return payload.message;

  const errorValue = payload.error;
  if (typeof errorValue === "string") return errorValue;
  if (isObject(errorValue) && typeof errorValue.message === "string") return errorValue.message;

  return null;
}

/**
 * A failed API call. It is still an Error whose message is the backend's own message, so existing handlers are unaffected;
 * the status and the backend's `error.details` ride along for callers that can use them (for example the per-field messages
 * of a rejected form).
 */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly details: unknown;

  constructor(message: string, status: number, details: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.details = details;
  }
}

function readErrorDetails(payload: unknown): unknown {
  if (!isObject(payload)) return null;
  const errorValue = payload.error;
  return isObject(errorValue) ? (errorValue.details ?? null) : null;
}

export async function parseApiResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let payload: unknown = {};

  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { message: text };
    }
  }

  if (!response.ok) {
    throw new ApiRequestError(readErrorMessage(payload) ?? "Request failed", response.status, readErrorDetails(payload));
  }

  return unwrapPayload<T>(payload);
}

/**
 * Fetches a plain-text body (a CSV export) through the same proxy. Failures surface the backend's own message — "this
 * export is over the row limit" must reach the administrator, not "Request failed".
 */
export async function callApiText(path: string, bearer?: string): Promise<string> {
  const response = await fetch(`/api/proxy/${path}`, {
    method: "GET",
    headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
    cache: "no-store",
  });

  const text = await response.text();
  if (response.ok) return text;

  let message: string | null = null;
  try {
    message = readErrorMessage(JSON.parse(text));
  } catch {
    message = null;
  }
  throw new Error(message ?? "Request failed");
}

export async function callApi<T>(path: string, init?: RequestInit, bearer?: string): Promise<T> {
  const response = await fetch(`/api/proxy/${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    cache: "no-store",
  });

  return parseApiResponse<T>(response);
}
