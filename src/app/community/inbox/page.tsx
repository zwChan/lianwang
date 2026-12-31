import { tr } from "@/i18n";
import { getTr } from "@/i18n/server";
import { timeAgo } from "@/lib/community";
import { withContext } from "@/lib/db";
import { inboxLine, markInboxSeen, readInbox } from "@/lib/inbox";
import { Notice, flash } from "@/components/Notice";
import { communityMember } from "../member";
import { setAllowMessagesAction } from "../actions";

export async function generateMetadata() {
  return { title: (await getTr())("inbox.inbox") };
}

/** What is addressed to this member here. Opening the page is looking: the count in the menu clears. */
export default async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const member = await communityMember();
  if (!member) return null;
  const { error, notice } = flash(await searchParams);
  const { items, seen } = await withContext({ chapterId: member.chapter.id, personId: member.person.id }, async (tx) => {
    const [m] = await tx<{ inbox_seen_at: Date | null }[]>`select inbox_seen_at from memberships where chapter_id = ${member.chapter.id} and person_id = ${member.person.id}`;
    const found = await readInbox(tx, member.chapter.id, member.person.id);
    await markInboxSeen(tx, member.chapter.id, member.person.id);
    return { items: found, seen: m?.inbox_seen_at ?? null };
  });
  const accepts = member.person.allow_messages;
  return (
    <div className="grid gap-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold">{tr("inbox.inbox")}</h1>
        <p className="muted text-sm mt-1">{tr("inbox.replies_mentions_messages_and_notices_for_you")}</p>
      </div>
      <Notice error={error} notice={notice} />
      <form action={setAllowMessagesAction} className="card flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="messages-switch">
        <span>{accepts ? tr("inbox.members_can_send_you_messages") : tr("inbox.you_do_not_accept_messages")}</span>
        <input type="hidden" name="allow" value={accepts ? "" : "on"} />
        <button className="btn btn-sm btn-ghost" type="submit">{accepts ? tr("inbox.stop_messages") : tr("inbox.accept_messages")}</button>
      </form>
      {items.length === 0 ? <p className="muted">{tr("inbox.nothing_here_yet")}</p> : (
        <ul className="grid gap-2" data-testid="inbox">
          {items.map((i) => (
            <li key={i.id} className="card grid gap-1" data-new={!seen || i.created_at > seen ? "" : undefined}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className={!seen || i.created_at > seen ? "font-semibold" : undefined}>{i.link ? <a href={i.link}>{inboxLine(tr, i)}</a> : inboxLine(tr, i)}</span>
                <span className="muted text-sm">{timeAgo(i.created_at)}</span>
              </div>
              {i.kind === "message" && <p className="whitespace-pre-line">{i.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
