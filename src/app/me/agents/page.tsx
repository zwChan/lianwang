import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { tr, locale } from "@/i18n";
import { getTr } from "@/i18n/server";
import { notFound } from "next/navigation";
import { withContext } from "@/lib/db";
import { requirePerson } from "@/lib/guard";
import { getHost, urlOn } from "@/lib/tenant";
import { CONNECTION_DAYS, type Mode } from "@/lib/agent";
import { msg } from "@/i18n";
import { Notice, flash } from "@/components/Notice";
import { CopyButton } from "@/components/CopyButton";
import { createAgentConnectionAction, endAgentConnectionAction, renewAgentConnectionAction } from "../actions";

export async function generateMetadata() {
  return { title: (await getTr())("common.connect_an_ai_assistant") };
}

const MODES: { mode: Mode; says: string; short: string }[] = [
  { mode: "read", says: msg("me.mode_read"), short: msg("me.read_only") },
  { mode: "prepare", says: msg("me.mode_prepare"), short: msg("me.can_read_and_prepare") },
  { mode: "act", says: msg("me.mode_act"), short: msg("me.can_read_and_act") },
];

type Row = { id: string; name: string; mode: Mode; created_at: Date; expires_at: Date; last_used_at: Date | null; revoked_at: Date | null };

/** A person's connections for their own AI agents in this chapter: make one, see them, renew or end them. */
export default async function Agents({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { chapter, person, viewer } = await requirePerson("/me/agents");
  if (chapter.kind !== "chapter" || viewer.membership?.status !== "active") notFound();
  const { error, notice } = flash(sp);
  const host = await getHost();
  const link = sp.key && /^[A-Za-z0-9_-]{20,80}$/.test(sp.key) ? urlOn(host, `/agent/${sp.key}`) : null;
  const rows = await withContext({ chapterId: chapter.id, personId: person.id }, (tx) =>
    tx<Row[]>`select id, name, mode, created_at, expires_at, last_used_at, revoked_at from agent_connections
              where chapter_id = ${chapter.id} and person_id = ${person.id} and revoked_at is null order by created_at desc limit 20`,
  );
  const when = new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short", timeZone: chapter.settings.timezone ?? "America/Los_Angeles" });
  const now = Date.now();
  return (
    <div className="mx-auto max-w-2xl grid gap-6">
      <section className="card grid gap-3">
        <h1 className="text-xl font-bold">{tr("common.connect_an_ai_assistant")}</h1>
        <Notice error={error} notice={notice} />
        <p className="text-sm">{tr("me.connect_your_own_ai_assistant_to_it", [chapter.name])}</p>
        <ul className="text-sm grid gap-1 list-disc pl-5">
          <li>{tr("me.it_can_see_what_you_can_see")}</li>
          <li>{tr("me.it_cannot_publish_anything_for_you_what")}</li>
          <li>{tr("me.a_connection_lasts_at_most_days_you", [CONNECTION_DAYS])}</li>
        </ul>
        {link && (
          <div className="notice notice-ok grid gap-2" data-testid="agent-link">
            <div className="text-sm">{tr("me.your_new_connection_address_shown_only_this")}</div>
            <code className="block break-all select-all text-sm">{link}</code>
            <div><CopyButton className="btn btn-sm" text={link} label={tr("common.copy_address")} done={tr("common.copied")} /></div>
            <div className="text-sm">{tr("me.for_claude_chatgpt_or_gemini")}</div>
            <code className="block break-all select-all text-sm" data-testid="agent-connector">{link}/mcp</code>
            <div><CopyButton className="btn btn-sm" text={`${link}/mcp`} label={tr("common.copy_address")} done={tr("common.copied")} /></div>
            <div className="text-sm muted">{tr("me.any_person_or_program_that_has_this")}</div>
          </div>
        )}
        <form action={createAgentConnectionAction} className="grid gap-3">
          <div><label className="label" htmlFor="name">{tr("me.give_this_connection_a_name")}</label><input id="name" name="name" className="input" maxLength={60} placeholder={tr("me.for_example_my_morning_assistant")} /></div>
          <fieldset className="grid gap-2">
            <legend className="label">{tr("me.what_may_it_do")}</legend>
            {MODES.map((m) => (
              <label key={m.mode} className="flex items-start gap-2 text-sm"><input type="radio" name="mode" value={m.mode} defaultChecked={m.mode === "prepare"} className="mt-1" /><span>{tr(m.says)}</span></label>
            ))}
          </fieldset>
          <div><button className="btn" type="submit">{tr("me.new_connection")}</button></div>
        </form>
      </section>
      {rows.length > 0 && (
        <section className="card" data-testid="agent-connections">
          <h2 className="font-bold mb-3">{tr("me.my_connections")}</h2>
          <ul className="grid gap-4">
            {rows.map((r) => {
              const expired = r.expires_at.getTime() < now;
              return (
                <li key={r.id} className="grid gap-1 text-sm">
                  <div className="font-semibold">{r.name} <span className="muted font-normal">· {tr(MODES.find((m) => m.mode === r.mode)!.short)}</span></div>
                  <div className="muted">
                    {expired ? tr("me.expired") : tr("me.ends", [when.format(r.expires_at)])} · {r.last_used_at ? tr("me.last_used", [when.format(r.last_used_at)]) : tr("me.not_used_yet")}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <form action={renewAgentConnectionAction}><input type="hidden" name="id" value={r.id} /><button className="btn btn-sm btn-ghost" type="submit">{tr("me.renew_for_days", [CONNECTION_DAYS])}</button></form>
                    <form action={endAgentConnectionAction}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit className="btn btn-sm btn-ghost" label={tr("me.end_connection")} /></form>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
