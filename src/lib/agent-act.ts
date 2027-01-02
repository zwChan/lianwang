// What an agent does itself, for a connection whose person chose "act": post, reply,
// organise an event, say they are going, and delete one post or reply of theirs.
// Each goes through the same functions as the forms, as that person, and is written to
// the chapter's log so an admin can tell it from what the person typed.
import { translate, DEFAULT_LANG, DEFAULT_TERMS } from "@/i18n/core";
import { ACTS_PER_HOUR, AgentError, DELETES_PER_DAY, as, siteChangeFrom, str, type Agent } from "./agent";
import { SiteError, publishTemplate, saveSite, startingData } from "./person-site";
import { pictureFrom } from "./agent-picture";
import { audit } from "./audit";
import { isUuid } from "./community";
import { REFUSAL, setGoing, writeEvent, writeReply, writeTopic, type Refusal, type Writer } from "./community-write";
import type { Tx } from "./db";
import { MAX_IMAGES } from "./limits";
import { MESSAGE_REFUSAL, deliver, sendMessage } from "./inbox";
import { invalidateSite } from "./site";
import { isTimeZone, timeZoneOr } from "./timezones";

export type Act = "post" | "reply" | "event" | "going" | "not_going" | "message" | "site" | "site_template" | "delete_post" | "delete_reply";
const ACTS: Act[] = ["post", "reply", "event", "going", "not_going", "message", "site", "site_template", "delete_post", "delete_reply"];

// What the site says to an agent is English (see the design's gaps).
const refuse = (why: Refusal) => new AgentError(why.startsWith("too_many") ? 429 : why === "muted" ? 403 : 400, translate(DEFAULT_LANG, DEFAULT_TERMS, REFUSAL[why]));

/** Runs one change as the agent's person, within the hourly limit, and writes it to the chapter's log. */
async function logged<T extends { target: string }>(a: Agent, action: string, fn: (tx: Tx, m: Writer) => Promise<T>): Promise<T> {
  return as(a, async (tx) => {
    const [{ n }] = await tx<{ n: number }[]>`
      select count(*)::int as n from audit_log
      where chapter_id = ${a.chapter.id} and actor_person_id = ${a.person.id} and action like 'agent.did.%' and at > now() - interval '1 hour'`;
    if (n >= ACTS_PER_HOUR) throw new AgentError(429, "Too many things done in the last hour. Try again later.");
    const done = await fn(tx, { chapterId: a.chapter.id, personId: a.person.id, isAdmin: a.isAdmin, muted: a.muted });
    await audit(tx, { chapterId: a.chapter.id, actorId: a.person.id, actorKind: "member", action: `agent.did.${action}`, target: done.target, detail: { connection: a.connectionName } });
    return done;
  });
}

export async function act(a: Agent, body: unknown): Promise<{ done: string; id?: string; url?: string; mentioned?: string[]; remarks?: string[]; note: string }> {
  const b = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const what = str(b.do, 20) as Act;
  if (a.mode !== "act") {
    throw new AgentError(403, a.mode === "prepare"
      ? `This connection prepares things for ${a.person.name} to confirm on the site; it cannot act itself. Use ${a.base}/prepare.`
      : `This connection may only read. ${a.person.name} can make one that may act at ${a.origin}/me/agents.`);
  }
  if (!ACTS.includes(what)) throw new AgentError(400, `"do" must be one of: ${ACTS.join(", ")}.`);
  const said = `Done as ${a.person.name}.`;

  if (what === "post") {
    const given = Array.isArray(b.pictures) ? b.pictures : [];
    if (given.length > MAX_IMAGES) throw new AgentError(400, `A post holds up to ${MAX_IMAGES} pictures.`);
    const images: string[] = [];
    for (const g of given) {
      const stored = await pictureFrom(a, g);
      if (stored) images.push(stored);
    }
    const title = str(b.title, 100);
    const { id, tell, mentioned } = await logged(a, "posted", async (tx, m) => {
      const done = await writeTopic(tx, m, { space: str(b.section_id, 80) || "forum", title, body: str(b.text, 5000), images, audience: b.share === "chapter" ? "chapter" : null, label: null, group: isUuid(str(b.group_id, 40)) ? str(b.group_id, 40) : null });
      if ("refused" in done) throw refuse(done.refused);
      return { ...done, target: title || done.id };
    });
    await Promise.all(tell.map((p) => deliver(a.chapter.id, p)));
    return { done: "posted", id, url: `${a.origin}/community/t/${id}`, mentioned, note: said };
  }

  if (what === "reply") {
    const topicId = isUuid(str(b.post_id, 40)) ? str(b.post_id, 40) : null;
    const eventId = !topicId && isUuid(str(b.event_id, 40)) ? str(b.event_id, 40) : null;
    const text = str(b.text, 3000);
    if (!text || (!topicId && !eventId)) throw new AgentError(400, "A reply needs \"text\" and either \"post_id\" or \"event_id\".");
    const { id, tell, mentioned } = await logged(a, "replied", async (tx, m) => {
      const done = await writeReply(tx, m, { topicId, eventId, body: text });
      if ("refused" in done) throw refuse(done.refused);
      return { ...done, target: topicId ?? eventId! };
    });
    await Promise.all(tell.map((p) => deliver(a.chapter.id, p)));
    return { done: "replied", id, url: `${a.origin}/community/${topicId ? `t/${topicId}` : `e/${eventId}`}`, mentioned, note: said };
  }

  if (what === "event") {
    const start = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(str(b.start, 40));
    const title = str(b.title, 120);
    if (!title || !start) throw new AgentError(400, "An event needs \"title\" and \"start\" as local time, YYYY-MM-DDTHH:MM. If the date or time is unclear, ask your person; do not guess.");
    const zone = str(b.time_zone, 60);
    const link = str(b.sign_up_url, 600);
    const cover = await pictureFrom(a, b.cover);
    const { id } = await logged(a, "organised", async (tx, m) => {
      const done = await writeEvent(tx, m, {
        title, local: `${start[1]}T${start[2]}`, zone: isTimeZone(zone) ? zone : timeZoneOr(a.chapter.settings.timezone),
        location: str(b.location, 200), luma: /^https?:\/\/[^\s]+$/i.test(link) ? link : null, summary: str(b.summary, 500), details: str(b.details, 10000), cover,
        // Putting an event on the public site stays the chapter's call, made on the site.
        visibility: b.share === "chapter" ? "members" : "network",
      });
      if ("refused" in done) throw refuse(done.refused);
      return { id: done.id, target: title };
    });
    invalidateSite(a.chapter.id);
    return { done: "organised", id, url: `${a.origin}/community/e/${id}`, note: `${said} ${a.person.name} is marked as going.` };
  }

  if (what === "site" || what === "site_template") {
    try {
      if (what === "site_template") {
        await publishTemplate(a.person, { key: str(b.key, 30).toLowerCase(), name: str(b.name, 60), purpose: str(b.purpose, 300), sample: b.sample });
        await logged(a, "published_template", async () => ({ target: str(b.key, 30) }));
        return { done: "published the template", note: said };
      }
      const { site, remarks } = await saveSite(a.person, startingData(a.person), siteChangeFrom(b));
      await logged(a, "changed_site", async () => ({ target: site.name }));
      return { done: "saved the site", url: `${a.origin}/u/${site.name}`, remarks, note: `${said} ${site.audience === "everyone" ? "It is open to everyone." : site.audience === "members" ? "It is open to signed-in members." : `Only ${a.person.name} can open it.`} They change that at ${a.origin}/me/site` };
    } catch (e) {
      if (e instanceof SiteError) throw new AgentError(400, e.message);
      throw e;
    }
  }

  if (what === "message") {
    const to = str(b.to, 40);
    if (!isUuid(to)) throw new AgentError(400, "\"to\" must be a member's id, as given with posts, replies and inbox items (\"author_id\", \"from_id\").");
    await logged(a, "messaged", async (tx, m) => {
      const refused = await sendMessage(tx, m, to, str(b.text, 1000));
      if (refused) throw new AgentError(refused === "too_many_messages" ? 429 : 400, translate(DEFAULT_LANG, DEFAULT_TERMS, MESSAGE_REFUSAL[refused]));
      return { target: to };
    });
    await deliver(a.chapter.id, to);
    return { done: "sent the message", note: said };
  }

  const id = str(what === "going" || what === "not_going" ? b.event_id : b.id, 40);
  if (!isUuid(id)) throw new AgentError(400, what === "going" || what === "not_going" ? "\"event_id\" must be the id of an event of this chapter." : "\"id\" must be the id of one post or one reply. There is no way to delete several at once.");

  if (what === "going" || what === "not_going") {
    await logged(a, what, async (tx, m) => {
      if (!(await setGoing(tx, m, id, what === "going"))) throw new AgentError(400, "\"event_id\" must be an event of this chapter.");
      return { target: id };
    });
    return { done: what, id, url: `${a.origin}/community/e/${id}`, note: said };
  }

  await logged(a, what === "delete_post" ? "deleted_post" : "deleted_reply", async (tx, m) => {
    const [{ n }] = await tx<{ n: number }[]>`
      select count(*)::int as n from audit_log
      where chapter_id = ${m.chapterId} and actor_person_id = ${m.personId} and action in ('agent.did.deleted_post', 'agent.did.deleted_reply') and at > now() - interval '1 day'`;
    if (n >= DELETES_PER_DAY) throw new AgentError(429, `An assistant can delete at most ${DELETES_PER_DAY} things a day. ${a.person.name} can delete more on the site.`);
    const [row] = what === "delete_post"
      ? await tx`update topics set deleted_at = now() where chapter_id = ${m.chapterId} and id = ${id} and deleted_at is null and author_id = ${m.personId} returning id`
      : await tx`update replies set deleted_at = now() where chapter_id = ${m.chapterId} and id = ${id} and deleted_at is null and author_id = ${m.personId} returning id`;
    if (!row) throw new AgentError(400, `That is not a ${what === "delete_post" ? "post" : "reply"} ${a.person.name} wrote in this chapter, or it is already deleted.`);
    return { target: id };
  });
  return { done: what === "delete_post" ? "deleted the post" : "deleted the reply", id, note: said };
}
