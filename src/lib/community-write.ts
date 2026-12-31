// What a member writes in their community: a post, a reply, an event, "I'm going".
// The forms and a person's agent both come through here, so there is one set of rules.
import { msg } from "@/i18n";
import type { Tx } from "./db";
import { listGroups } from "./community";
import { addInboxItem } from "./inbox";
import { resolveMentions } from "./mentions";

const TOPICS_PER_HOUR = 10;
const REPLIES_PER_HOUR = 60;

export type Writer = { chapterId: string; personId: string; isAdmin: boolean; muted: boolean };

/** Why something was not written, as the text key that says so. */
export const REFUSAL = {
  muted: msg("community.an_admin_has_muted_you_in_this"),
  no_space: msg("community.that_space_does_not_exist"),
  group_needs_text: msg("community.add_a_group_name_and_a_description"),
  needs_title: msg("community.add_a_title_and_some_text"),
  needs_text: msg("community.write_something_first"),
  too_many_posts: msg("community.you_are_posting_too_often_try_again"),
  group_ended: msg("community.this_group_has_ended_and_takes_no"),
  too_many_replies: msg("community.you_are_replying_too_often_try_again"),
  no_post: msg("community.that_post_no_longer_exists"),
  no_event: msg("community.that_event_no_longer_exists"),
} as const;
export type Refusal = keyof typeof REFUSAL;
/** `tell`: the people who now have something in their inbox, to deliver to once the transaction has ended. */
export type Written = { id: string; tell: string[]; mentioned: string[] } | { refused: Refusal };

/** One inbox item for each person newly named in a post or reply, and who they are. */
async function tellMentioned(tx: Tx, m: Writer, ids: string[], about: { title: string; link: string }): Promise<{ tell: string[]; mentioned: string[] }> {
  for (const personId of ids) await addInboxItem(tx, { chapterId: m.chapterId, personId, kind: "mention", fromId: m.personId, title: about.title, link: about.link });
  const names = ids.length ? await tx<{ name: string }[]>`select name from persons where id in ${tx(ids)}` : [];
  return { tell: ids, mentioned: names.map((n) => n.name) };
}

export type TopicInput = {
  space: string; title: string; body: string; images: string[];
  /** null: what the space starts a post with. A post can be narrower than its space, never wider. */
  audience: "network" | "chapter" | null;
  label: string | null; group: string | null;
};

export async function writeTopic(tx: Tx, m: Writer, t: TopicInput): Promise<Written> {
  const [space] = await tx<{ id: string; with_title: boolean; max_audience: string; default_audience: string; admins_only: boolean }[]>`
    select id, with_title, max_audience, default_audience, admins_only from spaces where chapter_id = ${m.chapterId} and slug = ${t.space} and kind = 'posts'`;
  if (m.muted) return { refused: "muted" };
  if (!space || (space.admins_only && !m.isAdmin)) return { refused: "no_space" };
  const audience = space.max_audience === "network" && (t.audience ?? space.default_audience) !== "chapter" ? "network" : "chapter";
  // A photo needs no words, except in a group, whose text is its introduction.
  if ((!t.body && (t.images.length === 0 || t.space === "groups")) || (space.with_title && !t.title)) {
    return { refused: t.space === "groups" ? "group_needs_text" : space.with_title ? "needs_title" : "needs_text" };
  }
  const [{ n }] = await tx<{ n: number }[]>`
    select count(*)::int as n from topics where chapter_id = ${m.chapterId} and author_id = ${m.personId} and created_at > now() - interval '1 hour'`;
  if (n >= TOPICS_PER_HOUR) return { refused: "too_many_posts" };
  // Only a forum post can belong to a group. The database checks the group is one of this chapter's.
  const group = t.space === "forum" ? t.group : null;
  if (group && !(await listGroups(tx, m.chapterId)).some((g) => g.id === group)) return { refused: "group_ended" };
  const named = await resolveMentions(tx, m.chapterId, m.personId, t.body);
  const [row] = await tx<{ id: string }[]>`
    insert into topics (chapter_id, space_id, author_id, title, body_md, images, audience, label, group_id)
    values (${m.chapterId}, ${space.id}, ${m.personId}, ${space.with_title ? t.title : ""}, ${named.text}, ${tx.json(t.images as never)}, ${audience}, ${t.label}, ${group})
    returning id`;
  return { id: row.id, ...(await tellMentioned(tx, m, named.ids, { title: space.with_title ? t.title : "", link: `/community/t/${row.id}` })) };
}

export async function writeReply(tx: Tx, m: Writer, r: { topicId: string | null; eventId: string | null; body: string }): Promise<Written> {
  const [{ n }] = await tx<{ n: number }[]>`
    select count(*)::int as n from replies where chapter_id = ${m.chapterId} and author_id = ${m.personId} and created_at > now() - interval '1 hour'`;
  if (m.muted) return { refused: "muted" };
  if (n >= REPLIES_PER_HOUR) return { refused: "too_many_replies" };
  const [on] = r.topicId
    ? await tx<{ owner: string | null; title: string }[]>`update topics set last_activity_at = now() where chapter_id = ${m.chapterId} and id = ${r.topicId} and deleted_at is null returning author_id as owner, title`
    : await tx<{ owner: string | null; title: string }[]>`select created_by as owner, title from events where chapter_id = ${m.chapterId} and id = ${r.eventId}`;
  if (!on) return { refused: r.topicId ? "no_post" : "no_event" };
  const named = await resolveMentions(tx, m.chapterId, m.personId, r.body);
  const [row] = await tx<{ id: string }[]>`
    insert into replies (chapter_id, topic_id, event_id, author_id, body_md) values (${m.chapterId}, ${r.topicId}, ${r.topicId ? null : r.eventId}, ${m.personId}, ${named.text}) returning id`;
  const about = { title: on.title, link: r.topicId ? `/community/t/${r.topicId}` : `/community/e/${r.eventId}` };
  // Whoever wrote the post, or organises the event, is told of the reply; naming them as well tells them nothing more.
  const owner = on.owner && on.owner !== m.personId ? on.owner : null;
  if (owner) await addInboxItem(tx, { chapterId: m.chapterId, personId: owner, kind: "reply", fromId: m.personId, ...about });
  const told = await tellMentioned(tx, m, named.ids.filter((id) => id !== owner), about);
  return { id: row.id, tell: [...(owner ? [owner] : []), ...told.tell], mentioned: told.mentioned };
}

export type EventInput = {
  title: string; zone: string;
  /** Wall-clock time in `zone`, YYYY-MM-DDTHH:MM. */
  local: string;
  location: string; luma: string | null; summary: string; details: string; cover: string | null;
  visibility: "public" | "network" | "members";
};

export async function writeEvent(tx: Tx, m: Writer, f: EventInput): Promise<Written> {
  if (m.muted) return { refused: "muted" };
  const [row] = await tx<{ id: string }[]>`
    insert into events (chapter_id, title, starts_at, timezone, location, luma_url, summary, details_md, visibility, created_by, cover_url)
    values (${m.chapterId}, ${f.title}, (${f.local}::text::timestamp at time zone ${f.zone}), ${f.zone}, ${f.location}, ${f.luma},
            ${f.summary}, ${f.details}, ${f.visibility}, ${m.personId}, ${f.cover})
    returning id`;
  // The organiser is going, naturally.
  await tx`insert into event_attendees (chapter_id, event_id, person_id) values (${m.chapterId}, ${row.id}, ${m.personId})`;
  return { id: row.id, tell: [], mentioned: [] };
}

/** Says the member is going to one of this chapter's events, or no longer is. False when there is no such event. */
export async function setGoing(tx: Tx, m: Writer, eventId: string, going: boolean): Promise<boolean> {
  if (!going) {
    await tx`delete from event_attendees where chapter_id = ${m.chapterId} and event_id = ${eventId} and person_id = ${m.personId}`;
    return true;
  }
  const [e] = await tx`select id from events where chapter_id = ${m.chapterId} and id = ${eventId}`;
  if (e) await tx`insert into event_attendees (chapter_id, event_id, person_id) values (${m.chapterId}, ${eventId}, ${m.personId}) on conflict do nothing`;
  return Boolean(e);
}
