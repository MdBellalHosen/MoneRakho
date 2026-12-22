import { z } from "zod";
import { quickAnswer } from "@/lib/ai/chat";
import { withAuth } from "@/lib/session";

export const POST = withAuth(async (request) =>
  quickAnswer(z.object({ kind: z.enum(["today", "week", "next"]) }).parse(await request.json()).kind),
);
