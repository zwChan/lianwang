import { tr, rich, lang } from "@/i18n";
import { frameDocument } from "@/lib/page-html";
import { codeFor, siteAfter, siteHead, siteOf, startingData, type SiteChange } from "@/lib/person-site";
import { PageFrame } from "@/components/PageFrame";
import { applyPreparedSiteAction } from "@/app/me/site/actions";
import { notFound } from "next/navigation";
import { withContext } from "@/lib/db";
import { listSpaces } from "@/lib/community";
import { timeZoneOr } from "@/lib/timezones";
import { Notice, flash } from "@/components/Notice";
import { EventForm } from "@/components/community/EventForm";
import { communityMember } from "../../member";
import { createEventAction, createReplyAction, createTopicAction, toggleAttendAction } from "../../actions";

/** What the person's site would be with the agent's change, drawn as it would be shown, with one button to save it. */
async function PreparedSite({ id, person, change }: { id: string; person: { id: string; name: string; intro_md: string }; change: string }) {
  let doc: string | null = null;
  try {
    const next = await siteAfter(await siteOf(person.id), person, startingData(person), JSON.parse(change) as SiteChange);
    doc = frameDocument(await codeFor(next), { lang: lang() }, siteHead(next, "", `/u/${next.name}`));
  } catch {
    doc = null; // the site changed since this was prepared, and the change no longer fits
  }
  return (
    <form action={applyPreparedSiteAction} className="card grid gap-3" data-testid="prepared-site">
      <input type="hidden" name="id" value={id} />
      {doc ? <PageFrame doc={doc} title={person.name} /> : <p className="muted">{tr("site.this_change_no_longer_fits")}</p>}
      {doc && <div><button className="btn" type="submit">{tr("site.save_to_my_site")}</button></div>}
    </form>
  );
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

/**
 * One prepared item, in the ordinary form for its kind, filled in. The member reads it,
 * changes what they like, and sends it with the same button and the same rules as always.
 */
export default async function WaitingItem({ params, searchParams }: Props) {
  const member = await communityMember();
  if (!member) return null;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { error, notice } = flash(await searchParams);
  const { item, spaces } = await withContext({ chapterId: member.chapter.id, personId: member.person.id }, async (tx) => ({
    item: (await tx<{ kind: string; payload: Record<string, string> }[]>`
      select kind, payload from agent_items where chapter_id = ${member.chapter.id} and person_id = ${member.person.id} and id = ${id} and status = 'waiting'`)[0],
    spaces: await listSpaces(tx, member.chapter.id),
  }));
  if (!item) notFound();
  const p = item.payload;
  const here = `/community/waiting/${id}`;
  return (
    <div className="grid gap-4 max-w-3xl">
      <a className="text-sm" href="/community/waiting">{tr("community.waiting_for_me")}</a>
      <p className="notice notice-ok">{tr("community.your_ai_assistant_prepared_this_it_has")}</p>
      <Notice error={error} notice={notice} />

      {item.kind === "post" && (
        <form action={createTopicAction} className="card grid gap-3" data-testid="prepared-post">
          <input type="hidden" name="agent_item" value={id} />
          <input type="hidden" name="back" value="/community" />
          <div>
            <label className="label" htmlFor="space">{tr("community.post_in")}</label>
            <select id="space" name="space" className="select" defaultValue={p.space}>
              {spaces.filter((s) => s.kind === "posts" && (!s.admins_only || member.isAdmin)).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
            </select>
          </div>
          <div><label className="label" htmlFor="title">{tr("common.title")}</label><input id="title" name="title" className="input" defaultValue={p.title} maxLength={100} /></div>
          <div><label className="label" htmlFor="body">{tr("community.text_2")}</label><textarea id="body" name="body" className="textarea" rows={8} defaultValue={p.body} maxLength={5000} required /></div>
          <div><button className="btn" type="submit">{tr("common.post")}</button></div>
        </form>
      )}

      {item.kind === "reply" && (
        <form action={createReplyAction} className="card grid gap-3" data-testid="prepared-reply">
          <input type="hidden" name="agent_item" value={id} />
          <input type="hidden" name={p.topic ? "topic" : "event"} value={p.topic || p.event} />
          <input type="hidden" name="back" value={p.topic ? `/community/t/${p.topic}` : `/community/e/${p.event}`} />
          <div className="text-sm">{rich(tr, "community.reply_to_title", [<a href={p.topic ? `/community/t/${p.topic}` : `/community/e/${p.event}`}>{p.title}</a>])}</div>
          <div><label className="label" htmlFor="body">{tr("community.your_reply")}</label><textarea id="body" name="body" className="textarea" rows={5} defaultValue={p.body} maxLength={3000} required /></div>
          <div><button className="btn" type="submit">{tr("community.reply")}</button></div>
        </form>
      )}

      {item.kind === "event" && (
        <EventForm action={createEventAction} canPublic={member.isAdmin} cancelHref={here} zone={timeZoneOr(member.chapter.settings.timezone)} draft={p} agentItem={id} />
      )}

      {item.kind === "site" && <PreparedSite id={id} person={member.person} change={p.change} />}
      {item.kind === "going" && (
        <form action={toggleAttendAction} className="card grid gap-3" data-testid="prepared-going">
          <input type="hidden" name="agent_item" value={id} />
          <input type="hidden" name="event" value={p.event} />
          <input type="hidden" name="back" value={`/community/e/${p.event}`} />
          <div>{rich(tr, "community.attend_title", [<a href={`/community/e/${p.event}`}>{p.title}</a>])}</div>
          <div><button className="btn" type="submit">{tr("community.i_m_going")}</button></div>
        </form>
      )}
    </div>
  );
}
