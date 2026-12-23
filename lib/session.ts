import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { auth } from "./auth";
import { errorResponse } from "./http";

/** Pages cannot set cookies, so only the API extends a login. */
export const getSession = async () => auth.api.getSession({ headers: await headers(), query: { disableRefresh: true } });

/** For pages. Sends visitors to the login page. */
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

type Context<P> = { params: Promise<P> };
type Handler<P> = (request: Request, params: P) => Promise<unknown>;

/**
 * For API routes. Checks the login, blocks requests that another website started,
 * and turns the returned value into JSON.
 */
export function withAuth<P = Record<string, never>>(handler: Handler<P>) {
  return async (request: Request, context: Context<P>) => {
    try {
      const login = await auth.api.getSession({ headers: request.headers, returnHeaders: true });
      // The refusal must not delete the cookie. An old tab can ask at the moment another tab logs in,
      // and would then delete the new login.
      if (!login.response) return NextResponse.json({ error: "Log in again" }, { status: 401 });

      const origin = request.headers.get("origin");
      if (request.method !== "GET" && origin && new URL(origin).host !== request.headers.get("host"))
        return NextResponse.json({ error: "Request blocked" }, { status: 403 });

      const result = await handler(request, await context.params);
      const response =
        result instanceof Response ? result : NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
      // Once a day this extends the login by another 30 days.
      for (const cookie of login.headers.getSetCookie()) response.headers.append("Set-Cookie", cookie);
      return response;
    } catch (error) {
      return errorResponse(error);
    }
  };
}
