import { ApiError } from "@/lib/http";
import { sendPushToAll } from "@/lib/push/send";
import { withAuth } from "@/lib/session";

export const POST = withAuth(async () => {
  const result = await sendPushToAll(
    { title: "Test from MoneRakho", body: "Notifications reach this phone.", path: "/settings#notifications" },
    600,
  );
  if (result.accepted === 0) throw new ApiError(502, result.error ?? "The notification was not accepted");
  return { accepted: result.accepted };
});
