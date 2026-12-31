// The inbox: what is addressed to one person in one chapter. Code decides what goes in
// (a reply to their post, a mention, a message, a notice). It reaches them through their own
// agent when it reads, through a personal agent's address if they gave one, and by email at
// most once until they have looked.
import { langOr, msg, termsOr, translator, type Tr } from "@/i18n";
import { db, withContext, type Tx } from "./db";
import { sendEmail } from "./email";
import { loadLanguages } from "./languages";
import { send } from "./outbound";
import { listChapters, urlOn } from "./tenant";

export type InboxKind = "reply" | "mention" | "message" | "notice";
export type InboxItem = { id: string; kind: InboxKind; from: string | null; from_id: string | null; from_admin: boolean; title: string; body: string; link: string; created_at: Date };

/** What the site itself tells a person. The code is stored; the words are looked up when shown. */
export const NOTICES: Record<string, string> = {
  post_removed: msg("inbox.an_admin_removed_your_post"),
  agent_address_off: msg("inbox.your_agent_address_was_switched_off"),
};

const FAILURES_BEFORE_OFF = 10;
const KEPT_DAYS = 90;

export type NewItem = { chapterId: string; personId: string; kind: InboxKind; fromId?: string | null; fromAdmin?: boolean; title?: string; body?: string; link?: string };

/** Adds one item. Call `deliver` for the same person once the transaction has ended. */
export async function addInboxItem(tx: Tx, i: NewItem): Promise<void> {
  await tx`insert into inbox_items (chapter_id, person_id, kind, from_person_id, from_admin, title, body, link)
           values (${i.chapterId}, ${i.personId}, ${i.kind}, ${i.fromId ?? null}, ${i.fromAdmin ?? false}, ${i.title ?? ""}, ${i.body ?? ""}, ${i.link ?? ""})`;
}

export const MESSAGE_MAX = 1000;
const MESSAGES_PER_DAY = 20;

export const MESSAGE_REFUSAL = {
  needs_text: msg("inbox.write_a_message_first"),
  no_member: msg("inbox.that_person_is_not_a_member_here"),
  messages_off: msg("inbox.this_member_does_not_accept_messages"),
  muted: msg("community.an_admin_has_muted_you_in_this"),
  too_many_messages: msg("inbox.you_have_sent_many_messages_today"),
} as const;
export type MessageRefusal = keyof typeof MESSAGE_REFUSAL;

/**
 * One member writes to another in the same chapter. The receiver must accept messages,
 * unless the writer is an admin of the chapter, whose message is marked and logged.
 */
export async function sendMessage(tx: Tx, from: { chapterId: string; personId: string; isAdmin: boolean; muted: boolean }, toId: string, text: string): Promise<MessageRefusal | null> {
  const body = text.trim().slice(0, MESSAGE_MAX);
  if (!body) return "needs_text";
  const [to] = await tx<{ name: string; allow_messages: boolean }[]>`
    select p.name, p.allow_messages from memberships m join persons p on p.id = m.person_id
    where m.chapter_id = ${from.chapterId} and m.person_id = ${toId} and m.status = 'active' and m.person_id <> ${from.personId}`;
  if (!to) return "no_member";
  if (!from.isAdmin && from.muted) return "muted";
  if (!from.isAdmin && !to.allow_messages) return "messages_off";
  const [{ n }] = await tx<{ n: number }[]>`select inbox_sent_today() as n`;
  if (n >= MESSAGES_PER_DAY) return "too_many_messages";
  await addInboxItem(tx, { chapterId: from.chapterId, personId: toId, kind: "message", fromId: from.personId, fromAdmin: from.isAdmin, body, link: `/community/members/${from.personId}` });
  if (from.isAdmin) await tx`insert into audit_log (chapter_id, actor_person_id, actor_kind, action, target) values (${from.chapterId}, ${from.personId}, 'admin', 'member.messaged', ${to.name})`;
  return null;
}

/** One line a person can read, for the list, the email and a personal agent. */
export function inboxLine(tr: Tr, i: Pick<InboxItem, "kind" | "from" | "from_admin" | "title" | "body">): string {
  const who = i.from ?? tr("inbox.someone");
  const title = i.title || tr("email.your_post");
  if (i.kind === "reply") return tr("inbox.replied_to", [who, title]);
  if (i.kind === "mention") return tr("inbox.mentioned_you_in", [who, title]);
  if (i.kind === "message") return tr(i.from_admin ? "inbox.an_admin_sent_you_a_message" : "inbox.sent_you_a_message", [who]);
  return tr(NOTICES[i.title] ?? "inbox.something_for_you", [i.body]);
}

/** A person's items in a chapter, newest first. Old ones are dropped on the way. */
export async function readInbox(tx: Tx, chapterId: string, personId: string, opts: { since?: Date | null; limit?: number } = {}): Promise<InboxItem[]> {
  await tx`delete from inbox_items where chapter_id = ${chapterId} and person_id = ${personId} and created_at < now() - ${`${KEPT_DAYS} days`}::interval`;
  return [...await tx<InboxItem[]>`
    select i.id, i.kind, p.name as "from", i.from_person_id as from_id, i.from_admin, i.title, i.body, i.link, i.created_at
    from inbox_items i left join persons p on p.id = i.from_person_id
    where i.chapter_id = ${chapterId} and i.person_id = ${personId} and (${opts.since ?? null}::timestamptz is null or i.created_at > ${opts.since ?? null})
    order by i.created_at desc limit ${opts.limit ?? 50}`];
}

/** The person has looked: on the site, through their agent, or through a delivery their personal agent accepted. */
export async function markInboxSeen(tx: Tx, chapterId: string, personId: string): Promise<void> {
  await tx`update memberships set inbox_seen_at = now() where chapter_id = ${chapterId} and person_id = ${personId}`;
}

export async function unseenCount(tx: Tx, chapterId: string, personId: string): Promise<number> {
  const [{ n }] = await tx<{ n: number }[]>`
    select count(*)::int as n from inbox_items i
    where i.chapter_id = ${chapterId} and i.person_id = ${personId}
      and i.created_at > coalesce((select inbox_seen_at from memberships m where m.chapter_id = ${chapterId} and m.person_id = ${personId}), '-infinity')`;
  return n;
}

/**
 * Tells a person something arrived in their inbox in a chapter: to their personal agent's
 * address when they gave one, otherwise by one email, and no further email until they have
 * looked. Never throws: a notice that cannot be sent must not undo what caused it.
 */
export async function deliver(chapterId: string, personId: string): Promise<void> {
  try {
    await loadLanguages();
    const sites = await listChapters();
    const chapter = sites.find((c) => c.id === chapterId);
    const network = sites.find((c) => c.kind === "network");
    if (!chapter?.host) return;
    const tr = translator(langOr(chapter.settings.language, langOr(network?.settings.language)), termsOr(network?.settings.terms));
    const link = (path: string) => urlOn(chapter.host!, path || "/community/inbox");
    const [person] = await db()<{ email: string; notify_replies: boolean; agent_url: string | null; agent_url_failures: number }[]>`
      select email, notify_replies, agent_url, agent_url_failures from persons where id = ${personId}`;
    if (!person) return;
    // Everything from here is the receiver's own business, so it runs as them: only they can read their inbox.
    const { items, emailed } = await withContext({ chapterId, personId }, async (tx) => {
      const [m] = await tx<{ inbox_seen_at: Date | null; inbox_emailed_at: Date | null }[]>`
        select inbox_seen_at, inbox_emailed_at from memberships where chapter_id = ${chapterId} and person_id = ${personId} and status = 'active'`;
      if (!m) return { items: [] as InboxItem[], emailed: true };
      return { items: await readInbox(tx, chapterId, personId, { since: m.inbox_seen_at }), emailed: Boolean(m.inbox_emailed_at && (!m.inbox_seen_at || m.inbox_emailed_at > m.inbox_seen_at)) };
    });
    if (items.length === 0) return;
    const newest = items[0];

    if (person.agent_url) {
      const accepted = await send(person.agent_url, {
        method: "POST", seconds: 5, maxBytes: 100_000,
        json: {
          text: `${inboxLine(tr, newest)}${newest.kind === "message" ? `: ${newest.body}` : ""} ${link(newest.link)}`, kind: newest.kind, from: newest.from, title: newest.title,
          ...(newest.kind === "message" ? { message: newest.body } : {}), link: link(newest.link), chapter: chapter.name, at: newest.created_at.toISOString(),
        },
      }).then((res) => res.status >= 200 && res.status < 300, () => false);
      if (accepted) {
        await db()`update persons set agent_url_failures = 0 where id = ${personId} and agent_url_failures > 0`;
        await withContext({ chapterId, personId }, (tx) => markInboxSeen(tx, chapterId, personId));
        return;
      }
      const off = person.agent_url_failures + 1 >= FAILURES_BEFORE_OFF;
      await db()`update persons set agent_url_failures = agent_url_failures + 1, agent_url = ${off ? null : person.agent_url} where id = ${personId}`;
      if (off) await withContext({ chapterId, personId }, (tx) => addInboxItem(tx, { chapterId, personId, kind: "notice", title: "agent_address_off", link: "/me" }));
    }

    if (!person.notify_replies || emailed) return;
    await sendEmail({
      to: person.email,
      subject: tr("inbox.things_are_waiting_for_you_at", [items.length, chapter.name]),
      text: [...items.slice(0, 3).map((i) => inboxLine(tr, i)), "", tr("inbox.open_your_inbox", [link("")]), tr("inbox.to_stop_these_emails", [link("/me")])].join("\n"),
    });
    await withContext({ chapterId, personId }, (tx) => tx`update memberships set inbox_emailed_at = now() where chapter_id = ${chapterId} and person_id = ${personId}`);
  } catch (error) {
    console.error("inbox delivery failed", error);
  }
}
