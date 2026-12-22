import { askChat, toChatDto } from "@/lib/ai/chat";
import { db } from "@/lib/db";
import { chatInput } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

export const maxDuration = 60;

export const GET = withAuth(async () => {
  const messages = await db.chatMessage.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  return messages.reverse().map(toChatDto);
});

export const POST = withAuth(async (request) => askChat(chatInput.parse(await request.json()).message));

export const DELETE = withAuth(async () => {
  await db.chatMessage.deleteMany();
});
