import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { auth } from "./auth";
import { errorResponse } from "./http";

export const getSession = async () => auth.api.getSession({ headers: await headers() });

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
      if (!(await auth.api.getSession({ headers: request.headers })))
        return NextResponse.json({ error: "Log in again" }, { status: 401 });

      const origin = request.headers.get("origin");
      if (request.method !== "GET" && origin && new URL(origin).host !== request.headers.get("host"))
        return NextResponse.json({ error: "Request blocked" }, { status: 403 });

      const result = await handler(request, await context.params);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
