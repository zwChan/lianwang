// The weekly email, against a real database: who gets it, what it says, and when nothing is sent.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { migrate } from "../../db/migrate";
import { seed } from "../../db/seed";
import type { Email } from "@/lib/email";

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL!;
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL!;
process.env.BASE_URL_SCHEME = "https";
process.env.PUBLIC_PORT = "443";

let owner: ReturnType<typeof postgres>;
let bay: string, admin: string, forum: string;
let weekly: typeof import("@/lib/weekly");
let close: () => Promise<void>;

async function run(): Promise<{ sent: number; mail: Email[] }> {
  const mail: Email[] = [];
  const sent = await weekly.sendWeeklyEmails(async (msgs) => void mail.push(...msgs));
  return { sent, mail };
}
/** Moves everything eight days into the past, as if a week went by. */
async function aWeekLater() {
  await owner`update chapters set weekly_sent_at = weekly_sent_at - interval '8 days'`;
  await owner`update topics set created_at = created_at - interval '8 days'`;
}

beforeAll(async () => {
  await migrate(ADMIN_URL, { reset: true });
  await seed(ADMIN_URL);
  owner = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  [{ id: bay }] = await owner`select id from chapters where slug = 'bay'`;
  [{ id: admin }] = await owner`select id from persons where email = 'admin@example.org'`;
  [{ id: forum }] = await owner`select id from spaces where chapter_id = ${bay} and slug = 'forum'`;
  const [{ id: quiet }] = await owner`insert into persons (email, name, notify_weekly) values ('quiet@example.org', 'Quiet', false) returning id`;
  const [{ id: gone }] = await owner`insert into persons (email, name) values ('gone@example.org', 'Gone') returning id`;
  await owner`insert into memberships (chapter_id, person_id, status) values (${bay}, ${quiet}, 'active'), (${bay}, ${gone}, 'removed')`;
  weekly = await import("@/lib/weekly");
  const { db } = await import("@/lib/db");
  close = () => db().end();
});

afterAll(async () => {
  await close?.();
  await owner?.end();
});

describe("the weekly email", () => {
  it("is off until a chapter's admin switches it on", async () => {
    await owner`insert into topics (chapter_id, space_id, author_id, title, body_md) values (${bay}, ${forum}, ${admin}, 'Picnic on Saturday', 'Bring a blanket.')`;
    expect(await run()).toEqual({ sent: 0, mail: [] });
  });

  it("goes to the chapter's members who want it, lists the week's posts, and skips a chapter with nothing new", async () => {
    await owner`update chapters set settings = settings || '{"weeklyEmail": true}' where kind = 'chapter'`;
    const { sent, mail } = await run();
    expect(sent).toBe(1);
    expect(mail.map((m) => m.to)).toEqual(["admin@example.org"]);
    expect(mail[0].text).toContain("Picnic on Saturday");
    expect(mail[0].text).toMatch(/https:\/\/bay\.lianwang\.localhost\/community\/t\/[0-9a-f-]{36}/);
    expect(mail[0].text).toContain("https://bay.lianwang.localhost/me");
  });

  it("is sent once a week, and not at all in a week with nothing new", async () => {
    expect((await run()).sent).toBe(0);
    await aWeekLater();
    expect((await run()).sent).toBe(0);
  });

  it("is sent for a newly added event, and lists events coming up", async () => {
    await aWeekLater();
    await owner`insert into events (chapter_id, title, starts_at, timezone, created_at) values
      (${bay}, 'Spring dinner', now() + interval '30 days', 'America/Los_Angeles', now()),
      (${bay}, 'Hike announced long ago', now() + interval '3 days', 'America/Los_Angeles', now() - interval '40 days'),
      (${bay}, 'Far and old', now() + interval '60 days', 'America/Los_Angeles', now() - interval '40 days')`;
    const { sent, mail } = await run();
    expect(sent).toBe(1);
    expect(mail[0].text).toContain("Spring dinner");
    expect(mail[0].text).toContain("Hike announced long ago");
    expect(mail[0].text).not.toContain("Far and old");
    expect(mail[0].text).not.toContain("Picnic on Saturday");
  });
});
