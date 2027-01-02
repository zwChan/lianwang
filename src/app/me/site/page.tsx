import { tr, locale } from "@/i18n";
import { getTr } from "@/i18n/server";
import { notFound } from "next/navigation";
import { requirePerson } from "@/lib/guard";
import { MAX_CODE_BYTES, STARTER, findTemplates, siteOf, siteVersions } from "@/lib/person-site";
import { getHost, hostForChapter, listChapters, urlOn } from "@/lib/tenant";
import { Notice, flash } from "@/components/Notice";
import { CopyButton } from "@/components/CopyButton";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { publishTemplateAction, restoreSiteVersionAction, saveSiteAction, withdrawTemplateAction } from "./actions";

export async function generateMetadata() {
  return { title: (await getTr())("site.my_personal_site") };
}

/** A person's own site: its address, who can see it, the template it follows, and its data. There is no other editor. */
export default async function MySite({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { person, viewer } = await requirePerson("/me/site");
  if (!viewer.isActiveMemberAnywhere && !viewer.isPlatformAdmin) notFound();
  const { error, notice } = flash(await searchParams);
  const [site, templates, versions] = await Promise.all([siteOf(person.id), findTemplates(), siteVersions(person.id)]);
  const network = (await listChapters()).find((c) => c.kind === "network");
  const host = (network && (await hostForChapter(network.id, await getHost()))) || (await getHost());
  const address = site ? urlOn(host, `/u/${site.name}`) : null;
  const when = new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short" });
  const mine = templates.filter((t) => t.author_id === person.id);
  const choose = (
    <div>
      <label className="label" htmlFor="template">{tr("site.template")}</label>
      <select id="template" name="template" className="select" defaultValue={site ? site.template_key ?? "" : STARTER}>
        {site?.code != null && <option value="">{tr("site.my_own_code")}</option>}
        {templates.map((t) => <option key={t.key} value={t.key}>{t.name}: {t.purpose}</option>)}
      </select>
    </div>
  );
  return (
    <div className="mx-auto max-w-2xl grid gap-6">
      <section className="card grid gap-3">
        <h1 className="text-xl font-bold">{tr("site.my_personal_site")}</h1>
        <Notice error={error} notice={notice} />
        <p className="text-sm">{tr("site.a_page_of_your_own")}</p>
        {!site ? (
          <form action={saveSiteAction} className="grid gap-3" data-testid="site-start">
            <div>
              <label className="label" htmlFor="name">{tr("site.name_for_the_address")}</label>
              <input id="name" name="name" className="input" maxLength={30} pattern="[a-z][a-z0-9-]{1,29}" required />
              <p className="muted text-xs mt-1">{tr("site.your_address_will_be", [urlOn(host, "/u/")])}</p>
            </div>
            {choose}
            <div>
              <label className="label" htmlFor="audience">{tr("site.who_can_open_it")}</label>
              <select id="audience" name="audience" className="select" defaultValue="everyone">
                <option value="everyone">{tr("site.everyone")}</option>
                <option value="members">{tr("site.members_only")}</option>
                <option value="nobody">{tr("site.nobody_but_me")}</option>
              </select>
              <p className="muted text-xs mt-1">{tr("site.it_starts_with_your_name_and_introduction")}</p>
            </div>
            <div><button className="btn" type="submit">{tr("site.start_my_site")}</button></div>
          </form>
        ) : (
          <form action={saveSiteAction} className="grid gap-3" data-testid="site-settings">
            <div className="text-sm">
              <a href={`/u/${site.name}`} className="font-semibold break-all" data-testid="site-address">{address}</a>
              {site.taken_down_at && <p className="notice notice-err mt-2">{tr("site.taken_down_only_you_see_it")}</p>}
            </div>
            <div>
              <label className="label" htmlFor="audience">{tr("site.who_can_open_it")}</label>
              <select id="audience" name="audience" className="select" defaultValue={site.audience}>
                <option value="everyone">{tr("site.everyone")}</option>
                <option value="members">{tr("site.members_only")}</option>
                <option value="nobody">{tr("site.nobody_but_me")}</option>
              </select>
            </div>
            {choose}
            <div>
              <label className="label" htmlFor="data">{tr("site.data")}</label>
              <textarea id="data" name="data" className="textarea font-mono text-xs" rows={12} defaultValue={JSON.stringify(site.data, null, 2)} />
              <p className="muted text-xs mt-1">{tr("site.data_is_what_your_site_says")}</p>
            </div>
            {site.code != null && (
              <div>
                <label className="label" htmlFor="code">{tr("site.my_own_code")}</label>
                <textarea id="code" name="code" className="textarea font-mono text-xs" rows={12} defaultValue={site.code} maxLength={MAX_CODE_BYTES} />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button className="btn" type="submit">{tr("common.save")}</button>
              {site.code == null && <button className="btn btn-ghost" type="submit" name="branch" value="1">{tr("site.branch")}</button>}
              <CopyButton className="btn btn-ghost" text={tr("site.instructions_for_my_assistant", [address ?? "", JSON.stringify(templates.map((t) => ({ key: t.key, purpose: t.purpose, shape: t.shape }))), JSON.stringify(site.data)])} label={tr("site.copy_instructions_for_my_assistant")} done={tr("common.copied")} />
            </div>
            <p className="muted text-xs">{tr("site.easiest_with_your_own_assistant")}</p>
          </form>
        )}
      </section>

      {site?.code != null && (
        <section className="card grid gap-3" data-testid="site-publish">
          <div>
            <h2 className="font-bold">{tr("site.publish_as_a_template")}</h2>
            <p className="muted text-sm mt-1">{tr("site.others_can_follow_your_code")}</p>
          </div>
          <form action={publishTemplateAction} className="grid gap-3 sm:grid-cols-[1fr_1fr]">
            <div><label className="label" htmlFor="tkey">{tr("site.template_key")}</label><input id="tkey" name="key" className="input" maxLength={30} pattern="[a-z][a-z0-9-]{1,29}" required /></div>
            <div><label className="label" htmlFor="tname">{tr("site.template_name")}</label><input id="tname" name="name" className="input" maxLength={60} required /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="tpurpose">{tr("site.what_it_is_for")}</label><input id="tpurpose" name="purpose" className="input" maxLength={300} required /></div>
            <div><button className="btn" type="submit">{tr("site.publish")}</button></div>
          </form>
        </section>
      )}
      {mine.length > 0 && (
        <section className="card" data-testid="site-my-templates">
          <h2 className="font-bold mb-3">{tr("site.templates_i_published")}</h2>
          <ul className="grid gap-2 text-sm">
            {mine.map((t) => (
              <li key={t.key} className="flex flex-wrap items-center justify-between gap-2">
                <span><span className="font-semibold">{t.name}</span> <span className="muted">· {t.key} · {tr("site.used_by", [t.sites])}</span></span>
                <form action={withdrawTemplateAction}><input type="hidden" name="key" value={t.key} /><ConfirmSubmit className="btn btn-sm btn-ghost" label={tr("site.withdraw")} /></form>
              </li>
            ))}
          </ul>
        </section>
      )}
      {versions.length > 0 && (
        <section className="card" data-testid="site-versions">
          <h2 className="font-bold mb-3">{tr("site.earlier_versions")}</h2>
          <ul className="grid gap-2 text-sm">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{v.kind === "data" ? tr("site.data") : tr("site.my_own_code")} <span className="muted">· {when.format(v.saved_at)}</span></span>
                <form action={restoreSiteVersionAction}><input type="hidden" name="id" value={v.id} /><ConfirmSubmit className="btn btn-sm btn-ghost" label={tr("site.put_this_back")} /></form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
