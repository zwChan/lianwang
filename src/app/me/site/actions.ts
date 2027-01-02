"use server";
import { getTr } from "@/i18n/server";
import { redirect } from "@/lib/action";
import { getContext } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db, withContext } from "@/lib/db";
import { withQuery } from "@/lib/guard";
import { addInboxItem, deliver } from "@/lib/inbox";
import { SiteError, publishTemplate, restoreVersion, saveSite, siteByName, siteOf, startingData, withdrawTemplate, type Audience, type SiteChange } from "@/lib/person-site";
import { settleAgentItem } from "@/lib/agent";

const HERE = "/me/site";
const field = (form: FormData, key: string, max: number) => String(form.get(key) ?? "").trim().slice(0, max);

/** The signed-in member. Only someone who belongs to a chapter, or runs the platform, has a site. */
async function owner() {
  const ctx = await getContext();
  const person = ctx?.session?.person;
  if (!ctx || !person) redirect("/signin?next=/me/site");
  if (!ctx.viewer.isActiveMemberAnywhere && !ctx.viewer.isPlatformAdmin) redirect("/me");
  return { ctx, person };
}

/** Shows a refusal in the chapter's words where there are some, otherwise as the module said it. */
async function attempt(back: string, fn: () => Promise<string>, done = back) {
  let notice: string;
  try {
    notice = await fn();
  } catch (e) {
    if (e instanceof SiteError) redirect(withQuery(back, { error: e.message }));
    throw e;
  }
  redirect(withQuery(done, { notice }));
}

/** Creates the site, or saves what its person changed on the settings page. */
export async function saveSiteAction(form: FormData) {
  const tr = await getTr();
  const { person } = await owner();
  const existing = await siteOf(person.id);
  const change: SiteChange = { audience: (field(form, "audience", 10) || undefined) as Audience | undefined };
  if (!existing) change.name = field(form, "name", 30).toLowerCase();
  const template = field(form, "template", 30);
  if (form.get("branch")) change.branch = true;
  else if (template && template !== (existing?.template_key ?? "")) change.template = template;
  const code = String(form.get("code") ?? "");
  if (existing?.code != null && !change.template && code.trim()) change.code = code;
  const raw = String(form.get("data") ?? "").trim();
  if (raw) {
    try {
      change.data = JSON.parse(raw);
    } catch {
      redirect(withQuery(HERE, { error: tr("site.the_data_is_not_valid_json") }));
    }
  }
  await attempt(HERE, async () => {
    const { remarks } = await saveSite(person, startingData(person), change);
    return remarks.length ? tr("site.saved_with_remarks", [remarks.join(" ")]) : tr("common.saved");
  });
}

export async function restoreSiteVersionAction(form: FormData) {
  const tr = await getTr();
  const { person } = await owner();
  await attempt(HERE, async () => ((await restoreVersion(person, field(form, "id", 40))) ? tr("site.put_back") : tr("community.that_could_not_be_saved")));
}

export async function publishTemplateAction(form: FormData) {
  const tr = await getTr();
  const { person } = await owner();
  await attempt(HERE, async () => {
    await publishTemplate(person, { key: field(form, "key", 30).toLowerCase(), name: field(form, "name", 60), purpose: field(form, "purpose", 300) });
    return tr("site.template_published");
  });
}

export async function withdrawTemplateAction(form: FormData) {
  const tr = await getTr();
  const { person } = await owner();
  await withdrawTemplate(person.id, field(form, "key", 30));
  redirect(withQuery(HERE, { notice: tr("site.template_withdrawn") }));
}

/** The person saves what their agent prepared for their site, having seen it drawn. */
export async function applyPreparedSiteAction(form: FormData) {
  const tr = await getTr();
  const { ctx, person } = await owner();
  const id = field(form, "id", 40);
  const [item] = await withContext({ chapterId: ctx.chapter.id, personId: person.id }, (tx) =>
    tx<{ payload: { change: string } }[]>`select payload from agent_items where chapter_id = ${ctx.chapter.id} and person_id = ${person.id} and id = ${id} and status = 'waiting' and kind = 'site'`);
  if (!item) redirect("/community/waiting");
  await attempt(`/community/waiting/${id}`, async () => {
    // What an agent prepares never changes who can see the site.
    const { audience: _ignored, ...change } = JSON.parse(item.payload.change) as SiteChange;
    await saveSite(person, startingData(person), change);
    await withContext({ chapterId: ctx.chapter.id, personId: person.id }, (tx) => settleAgentItem(tx, { chapterId: ctx.chapter.id, personId: person.id }, id));
    return tr("common.saved");
  }, HERE);
}

/** A platform admin takes a personal site out of view, or puts it back. Its person is told when it goes, and still sees it themselves. */
export async function takeDownSiteAction(form: FormData) {
  const tr = await getTr();
  const ctx = await getContext();
  const admin = ctx?.session?.person;
  const name = field(form, "name", 30);
  if (!ctx || !admin || !ctx.viewer.isPlatformAdmin) redirect(`/u/${name}`);
  const site = await siteByName(name);
  if (!site) redirect("/");
  const back = form.get("back") === "1";
  await db()`update person_sites set taken_down_at = ${back ? null : new Date()} where person_id = ${site.person_id}`;
  // The notice goes to the person's inbox in a chapter they belong to: this one if they are a member here.
  const [home] = await withContext({ personId: site.person_id }, (tx) =>
    tx<{ chapter_id: string }[]>`select chapter_id from memberships where person_id = ${site.person_id} and status = 'active' order by (chapter_id = ${ctx.chapter.id}) desc, joined_at limit 1`);
  await withContext({ chapterId: ctx.chapter.id, personId: admin.id }, (tx) =>
    audit(tx, { chapterId: ctx.chapter.id, actorId: admin.id, actorKind: "platform", action: back ? "site.put_back" : "site.taken_down", target: site.name }));
  if (home && !back) {
    await withContext({ chapterId: home.chapter_id, personId: admin.id }, (tx) =>
      addInboxItem(tx, { chapterId: home.chapter_id, personId: site.person_id, kind: "notice", fromId: admin.id, fromAdmin: true, title: "site_taken_down", body: site.name, link: "/me/site" }));
    await deliver(home.chapter_id, site.person_id);
  }
  redirect(withQuery(`/u/${site.name}`, { notice: back ? tr("site.put_back") : tr("site.taken_down_notice", [site.name]) }));
}
