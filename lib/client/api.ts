"use client";

/** An error from the server, already written for people. */
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly field?: string,
  ) {
    super(message);
  }
}

export async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new RequestError(navigator.onLine ? "The server cannot be reached. Try again" : "You are offline. Connect to the internet and try again", 0);
  }
  if (response.status === 401) {
    window.location.href = "/login";
    throw new RequestError("Log in again", 401);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(data?.error ?? "Something went wrong. Try again", response.status, data?.field);
  return data as T;
}

export const fetcher = <T,>(url: string) => request<T>(url);
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again");
