import { describe, expect, it } from "vitest";
import { databaseUrls } from "../scripts/setup";

describe("database address from Supabase", () => {
  const copied = "postgresql://postgres.abc:[YOUR-DATABASE-PASSWORD]@aws-0-eu-west-1.pooler.supabase.com:6543/postgres";
  it("adds the password, makes special characters safe, and gives both ports", () => {
    const { DATABASE_URL, DIRECT_URL } = databaseUrls(copied, "p@ss#1/2%");
    expect(decodeURIComponent(new URL(DATABASE_URL).password)).toBe("p@ss#1/2%");
    expect([new URL(DATABASE_URL).port, new URL(DIRECT_URL).port]).toEqual(["6543", "5432"]);
    expect(new URL(DATABASE_URL).username).toBe("postgres.abc");
  });
  it("refuses a missing password and other text", () => {
    expect(() => databaseUrls(copied, "")).toThrow();
    expect(() => databaseUrls("hello", "x")).toThrow();
  });
});
