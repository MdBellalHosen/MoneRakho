import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { auth } from "../lib/auth";
import { db } from "../lib/db";

/** Creates the admin, or resets the email and password of the existing one. */
async function main() {
  const { email, password } = await ask();
  const hash = await (await auth.$context).password.hash(password);

  const existing = await db.user.findFirst({ orderBy: { createdAt: "asc" } });
  const user = existing
    ? await db.user.update({ where: { id: existing.id }, data: { email } })
    : await db.user.create({ data: { id: randomUUID(), name: "Admin", email, emailVerified: true } });

  const account = await db.account.findFirst({ where: { userId: user.id, providerId: "credential" } });
  if (account) await db.account.update({ where: { id: account.id }, data: { password: hash } });
  else
    await db.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: "credential", userId: user.id, password: hash },
    });

  // A new password logs out every device, and clears a login block.
  await db.session.deleteMany({ where: { userId: user.id } });
  await db.rateLimit.deleteMany({});
  console.log(existing ? `Admin updated: ${email}` : `Admin created: ${email}`);
}

async function ask() {
  let email = process.env.ADMIN_EMAIL;
  let password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    let hidden = false;
    const output = new Writable({
      write(chunk, _, done) {
        if (!hidden) process.stdout.write(chunk);
        done();
      },
    });
    const rl = createInterface({ input: process.stdin, output, terminal: true });
    email = await rl.question("Admin email: ");
    process.stdout.write("Password (10 characters or more, not shown while you type): ");
    hidden = true;
    password = await rl.question("");
    rl.close();
    process.stdout.write("\n");
  }
  return z
    .object({
      email: z.string().trim().toLowerCase().pipe(z.email("That is not an email address")),
      password: z.string().min(10, "Use at least 10 characters").max(128),
    })
    .parse({ email, password });
}

main()
  .catch((error) => {
    console.error(error instanceof z.ZodError ? error.issues[0].message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
