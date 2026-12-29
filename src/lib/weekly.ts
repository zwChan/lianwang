// The weekly email: for each chapter whose admin switched it on, what members posted and
// which events were added since the last one, plus the events coming up. A week with
// nothing new sends nothing. Started from outside once a day or once a week (/api/weekly).
import { langOr, termsOr, translator } from "@/i18n";
import { localeOf } from "@/i18n/core";
import { db, withContext } from "./db";
import { sendEmails, type Email } from "./email";
import { loadLanguages } from "./languages";
import { listChapters, urlOn } from "./tenant";
import { plainText } from "./community";
import { timeZoneOr, zoneName } from "./timezones";

const LISTED = 5;
const COMING_DAYS = 14;

type Due = { id: string; since: Date };
type PostLine = { id: string; title: string; body_md: string; by: string };
type EventLine = { id: string; title: string; starts_at: Date; timezone: string; location: string; is_new: boolean };

/**
 * Sends every weekly email that is due and returns how many chapters got one. A chapter is
 * claimed before anything is sent, so two calls at once, or a call from a stranger, cannot
 * send a week twice or early.
 */
export async function sendWeeklyEmails(send: (msgs: Email[]) => Promise<void> = sendEmails): Promise<number> {
  const due = await db()<Due[]>`
    with due as (
      select id, weekly_sent_at as last from chapters
      where kind = 'chapter' and status = 'active' and settings->>'weeklyEmail' = 'true'
        and (weekly_sent_at is null or weekly_sent_at < now() - interval '6 days')
      for update skip locked)
    update chapters c set weekly_sent_at = now() from due where c.id = due.id
    returning c.id, greatest(coalesce(due.last, now() - interval '7 days'), now() - interval '14 days') as since`;
  if (due.length === 0) return 0;
  await loadLanguages();
  const sites = await listChapters();
  const network = sites.find((c) => c.kind === "network");
  let sent = 0;
  for (const { id, since } of due) {
    const chapter = sites.find((c) => c.id === id);
    if (!chapter?.host) continue;
    const { posts, events, to } = await withContext({ chapterId: id }, async (tx) => ({
      posts: await tx<PostLine[]>`
        select t.id, t.title, t.body_md, p.name as by from topics t join persons p on p.id = t.author_id
        where t.chapter_id = ${id} and t.deleted_at is null and t.created_at > ${since} order by t.created_at desc`,
      events: await tx<EventLine[]>`
        select id, title, starts_at, timezone, location, created_at > ${since} as is_new from events
        where chapter_id = ${id} and starts_at > now() and (created_at > ${since} or starts_at < now() + ${COMING_DAYS} * interval '1 day')
        order by starts_at`,
      to: await tx<{ email: string }[]>`
        select p.email from memberships m join persons p on p.id = m.person_id
        where m.chapter_id = ${id} and m.status = 'active' and p.notify_weekly`,
    }));
    if (to.length === 0 || (posts.length === 0 && !events.some((e) => e.is_new))) continue;
    const lang = langOr(chapter.settings.language, langOr(network?.settings.language));
    const tr = translator(lang, termsOr(network?.settings.terms));
    const zone = timeZoneOr(chapter.settings.timezone, timeZoneOr(network?.settings.timezone));
    const link = (path: string) => urlOn(chapter.host!, path);
    const when = (e: EventLine) => {
      const at = e.timezone || zone;
      return `${new Intl.DateTimeFormat(localeOf(lang), { timeZone: at, dateStyle: "medium", timeStyle: "short" }).format(e.starts_at)} ${zoneName(at, localeOf(lang))}`;
    };
    const short = (s: string) => (s.length > 70 ? `${s.slice(0, 70)}…` : s);
    const lines: string[] = [];
    if (posts.length > 0) {
      lines.push(tr("email.weekly_new_posts"), "");
      for (const p of posts.slice(0, LISTED)) lines.push(tr("email.weekly_post_line", [short(p.title || plainText(p.body_md).split("\n")[0]) || tr("community.post_photo"), p.by]), link(`/community/t/${p.id}`), "");
      if (posts.length > LISTED) lines.push(tr("email.weekly_more_posts", [posts.length - LISTED]), "");
    }
    if (events.length > 0) {
      lines.push(tr("email.weekly_coming_events"), "");
      for (const e of events.slice(0, LISTED)) lines.push(tr("email.weekly_event_line", [e.title, when(e)]), link(`/community/e/${e.id}`), "");
    }
    lines.push(tr("email.weekly_open", [link("/community")]), "", tr("email.weekly_stop", [link("/me")]));
    const subject = tr("email.weekly_subject", [chapter.name]);
    const text = lines.join("\n");
    await send(to.map((r) => ({ to: r.email, subject, text })));
    sent++;
  }
  return sent;
}
