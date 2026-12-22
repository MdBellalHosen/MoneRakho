import { NextResponse } from "next/server";
import { ZodError } from "zod";

/** An error with a message that is safe to show to the person. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    return NextResponse.json({ error: issue?.message ?? "Check the form", field: issue?.path.join(".") }, { status: 400 });
  }
  if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  console.error(error);
  return NextResponse.json({ error: "Something went wrong on the server. Try again" }, { status: 500 });
}
