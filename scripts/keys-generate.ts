import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";

const keys = generateVAPIDKeys();
const secret = () => randomBytes(32).toString("base64url");

console.log(`Copy these lines into .env and into Vercel. Keep them secret, and do not change them later.

NEXT_PUBLIC_VAPID_PUBLIC_KEY="${keys.publicKey}"
VAPID_PRIVATE_KEY="${keys.privateKey}"
BETTER_AUTH_SECRET="${secret()}"
CRON_SECRET="${secret()}"`);
