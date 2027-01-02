import { notFound } from "next/navigation";
import { tr } from "@/i18n";
import { withContext } from "@/lib/db";
import { MESSAGE_MAX } from "@/lib/inbox";
import { MemberProfile } from "@/components/MemberDirectory";
import { Notice, flash } from "@/components/Notice";
import { communityMember } from "../../member";
import { sendMessageAction } from "../../actions";

export default async function Member({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const member = await communityMember();
  if (!member) return null;
  const { id } = await params;
  const profile = await MemberProfile({ chapter: member.chapter, personId: member.person.id, basePath: "/community/members", id });
  if (!profile) notFound();
  const { error, notice } = flash(await searchParams);
  // A message goes to a member of this chapter. Everyone can see whether they accept one; an admin can always write.
  const [here] = id === member.person.id ? [] : await withContext({ chapterId: member.chapter.id, personId: member.person.id }, (tx) =>
    tx<{ allow_messages: boolean; agent_url: string | null; site: string | null }[]>`
      select p.allow_messages, p.agent_url,
             (select s.name from person_sites s where s.person_id = p.id and s.audience <> 'nobody' and s.taken_down_at is null) as site from memberships m join persons p on p.id = m.person_id
      where m.chapter_id = ${member.chapter.id} and m.person_id = ${id} and m.status = 'active'`);
  return (
    <div className="grid gap-4 max-w-2xl">
      <Notice error={error} notice={notice} />
      {profile}
      {here?.site && <p className="card text-sm" data-testid="personal-site"><a href={`/u/${here.site}`}>{tr("site.their_personal_site")}</a></p>}
      {here?.agent_url && (
        <p className="card text-sm grid gap-1" data-testid="agent-address">
          <span>{tr("inbox.their_agents_address")}</span>
          <code className="break-all select-all">{here.agent_url}</code>
        </p>
      )}
      {here && (here.allow_messages || member.isAdmin ? (
        <form action={sendMessageAction} className="card grid gap-2" data-testid="message-form">
          <input type="hidden" name="to" value={id} />
          <label className="label" htmlFor="message">{here.allow_messages ? tr("inbox.send_a_message") : tr("inbox.send_a_message_as_an_admin")}</label>
          <textarea id="message" name="body" className="textarea !min-h-[4.5rem]" maxLength={MESSAGE_MAX} required />
          <p className="muted text-xs">{tr("inbox.only_they_will_read_it")}</p>
          <div><button className="btn" type="submit">{tr("inbox.send")}</button></div>
        </form>
      ) : <p className="muted text-sm" data-testid="no-messages">{tr("inbox.this_member_does_not_accept_messages")}</p>)}
    </div>
  );
}
