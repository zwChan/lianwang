// A member's personal site: shared templates (code) and one record of data per person.
// The site is never built. On a visit the code is sent in the sealed frame pages use and is
// handed the person's public data and the path; it draws the page in the visitor's browser.
// The platform does not interpret the data. See docs/design.md.
import { db, withContext } from "./db";
import { cached, invalidate } from "./cache";

export const SITE_NAME = /^[a-z][a-z0-9-]{1,29}$/;
export const MAX_DATA_BYTES = 1_000_000;
export const MAX_CODE_BYTES = 400_000;
const KEPT_VERSIONS = 10;
const MAX_OWN_TEMPLATES = 5;
export const STARTER = "card";

export type Audience = "everyone" | "members" | "nobody";
export type Json = Record<string, unknown>;
export type SiteTemplate = { key: string; name: string; purpose: string; shape: Json; sample: Json; code: string; ready_made: boolean; author_id: string | null; by: string | null; sites: number; updated_at: Date };
export type PersonSite = {
  person_id: string; owner: string; name: string; template_key: string | null; code: string | null; data: Json;
  audience: Audience; taken_down_at: Date | null; updated_at: Date;
};

const isObject = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** What a page and the public are given: the data without the keys the person kept private, which start with "_". */
export const publicData = (data: Json): Json => Object.fromEntries(Object.entries(data).filter(([k]) => !k.startsWith("_")));

/** What the data lacks or holds beyond what a template draws: remarks for whoever wrote it, never a refusal. */
export function remarksOn(data: Json, shape: Json): string[] {
  const kind = (v: unknown) => (Array.isArray(v) ? "a list" : isObject(v) ? "a group of values" : "a single value");
  const out: string[] = [];
  for (const [k, want] of Object.entries(shape)) {
    if (!(k in data)) out.push(`The template can draw "${k}" (${Array.isArray(want) ? "a list" : String(isObject(want) ? "a group of values" : want)}); the data has none.`);
    else if (kind(data[k]) !== kind(want)) out.push(`"${k}" should be ${kind(want)}; the data has ${kind(data[k])}.`);
  }
  for (const k of Object.keys(data)) if (!(k in shape) && !k.startsWith("_")) out.push(`The template does not draw "${k}".`);
  return out;
}

/** What a new site starts with: what the person already said about themselves in their profile. */
export const startingData = (person: { name: string; intro_md?: string }): Json => ({ name: person.name, line: "", about: person.intro_md ?? "", links: [] });

/** The kinds of a person's data without any of its values, for a template published from their site. */
export function shapeOf(data: Json): Json {
  const of = (v: unknown): unknown => (Array.isArray(v) ? [v.length ? of(v[0]) : "text"] : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, of(x)])) : typeof v === "number" ? "number" : "text");
  return Object.fromEntries(Object.entries(publicData(data)).map(([k, v]) => [k, of(v)]));
}

/** The document shown in the frame: the code, handed the site's public facts. A "<" in the data cannot end the script. */
export function siteHead(site: { data: Json; name: string; owner: string; updated_at: Date }, path: string, address: string): string {
  const handed = { data: publicData(site.data), path, address, owner: site.owner, updated: site.updated_at.toISOString() };
  return `<script>window.site=${JSON.stringify(handed).replace(/</g, "\\u003c").replace(new RegExp("[" + String.fromCharCode(0x2028, 0x2029) + "]", "g"), "")};</script>`;
}

// ---------- templates ----------

const TEMPLATE = `t.key, t.name, t.purpose, t.shape, t.sample, t.code, t.ready_made, t.author_id, t.updated_at, p.name as by,
  (select count(*)::int from person_sites s where s.template_key = t.key) as sites`;

/** The templates, most used first, narrowed by words of their name or purpose. */
export async function findTemplates(q = ""): Promise<SiteTemplate[]> {
  const like = `%${q.trim().slice(0, 60).replace(/[%_\\]/g, "\\$&")}%`;
  return [...await db()<SiteTemplate[]>`
    select ${db().unsafe(TEMPLATE)} from site_templates t left join persons p on p.id = t.author_id
    where t.key ilike ${like} or t.name ilike ${like} or t.purpose ilike ${like}
    order by t.ready_made desc, sites desc, t.key limit 50`];
}

export const templateByKey = (key: string): Promise<SiteTemplate | null> =>
  cached(`site-template:${key}`, 30_000, async () => (await db()<SiteTemplate[]>`
    select ${db().unsafe(TEMPLATE)} from site_templates t left join persons p on p.id = t.author_id where t.key = ${key}`)[0] ?? null);

// ---------- a person's site ----------

const SITE = `s.person_id, p.name as owner, s.name, s.template_key, s.code, s.data, s.audience, s.taken_down_at, s.updated_at`;
/** The site at /u/<name>, while its person is still a member somewhere. */
export async function siteByName(name: string): Promise<PersonSite | null> {
  if (!SITE_NAME.test(name)) return null;
  const [site] = await db()<PersonSite[]>`select ${db().unsafe(SITE)} from person_sites s join persons p on p.id = s.person_id where s.name = ${name}`;
  if (!site) return null;
  // Memberships are a chapter's rows; a person's own are readable as that person.
  const [member] = await withContext({ personId: site.person_id }, (tx) => tx`select 1 from memberships where person_id = ${site.person_id} and status = 'active' limit 1`);
  const [admin] = member ? [member] : await db()`select 1 from platform_admins where person_id = ${site.person_id}`;
  return admin ? site : null;
}

export async function siteOf(personId: string): Promise<PersonSite | null> {
  return (await db()<PersonSite[]>`select ${db().unsafe(SITE)} from person_sites s join persons p on p.id = s.person_id where s.person_id = ${personId}`)[0] ?? null;
}

/** The code a site runs: its own when the person branched, otherwise its template's, otherwise the starter's. */
export async function codeFor(site: Pick<PersonSite, "template_key" | "code">): Promise<string> {
  if (site.code != null) return site.code;
  return (await templateByKey(site.template_key ?? STARTER))?.code ?? (await templateByKey(STARTER))?.code ?? "";
}

export type SiteChange = {
  /** Only when the site is first made. */
  name?: string;
  /** Follow this template. Own code, if any, is set aside. */
  template?: string;
  /** Copy the current template's code into the person's own, and stop following. */
  branch?: boolean;
  code?: string;
  data?: unknown;
  set?: unknown; add?: unknown; remove?: unknown;
  audience?: Audience;
};

export class SiteError extends Error {}

/** The data after a change: replaced whole, or with some keys set, some lists added to, some keys removed. */
export function changedData(data: Json, c: SiteChange): Json {
  let next = c.data === undefined ? { ...data } : isObject(c.data) ? { ...c.data } : null;
  if (!next) throw new SiteError("\"data\" must be a JSON object.");
  if (c.set !== undefined) {
    if (!isObject(c.set)) throw new SiteError("\"set\" must be an object of key to new value.");
    next = { ...next, ...c.set };
  }
  if (c.add !== undefined) {
    if (!isObject(c.add)) throw new SiteError("\"add\" must be an object of list name to the entry to add.");
    for (const [k, v] of Object.entries(c.add)) next[k] = [v, ...(Array.isArray(next[k]) ? (next[k] as unknown[]) : [])];
  }
  if (c.remove !== undefined) {
    if (!Array.isArray(c.remove)) throw new SiteError("\"remove\" must be a list of keys.");
    for (const k of c.remove) delete next[String(k)];
  }
  if (Buffer.byteLength(JSON.stringify(next)) > MAX_DATA_BYTES) throw new SiteError("The data can be at most 1 MB.");
  return next;
}

/** What the site would be after a change, without saving it. Throws SiteError with a sentence when the change cannot be made. */
export async function siteAfter(site: PersonSite | null, person: { id: string; name: string }, starting: Json, c: SiteChange): Promise<PersonSite> {
  const base: PersonSite = site ?? { person_id: person.id, owner: person.name, name: "", template_key: STARTER, code: null, data: starting, audience: "everyone", taken_down_at: null, updated_at: new Date() };
  const next = { ...base, data: changedData(base.data, c), updated_at: new Date() };
  if (!site) {
    if (!SITE_NAME.test(c.name ?? "")) throw new SiteError("Choose a name for the address: 2 to 30 lower-case letters, numbers or hyphens, starting with a letter.");
    next.name = c.name!;
  }
  if (c.template !== undefined) {
    if (!(await templateByKey(c.template))) throw new SiteError(`There is no template called "${c.template}".`);
    next.template_key = c.template;
    next.code = null;
  }
  if (c.branch) next.code = await codeFor(next);
  if (c.code !== undefined) {
    if (typeof c.code !== "string" || !c.code.trim()) throw new SiteError("\"code\" must be an HTML document.");
    next.code = c.code;
  }
  if (next.code != null) {
    if (Buffer.byteLength(next.code) > MAX_CODE_BYTES) throw new SiteError("The code can be at most 400 KB.");
    next.template_key = null;
  }
  if (c.audience !== undefined) {
    if (!["everyone", "members", "nobody"].includes(c.audience)) throw new SiteError("\"audience\" must be everyone, members or nobody.");
    next.audience = c.audience;
  }
  return next;
}

/** Saves a change to a person's site, keeping what it replaced, and says what the template makes of the data. */
export async function saveSite(person: { id: string; name: string }, starting: Json, c: SiteChange): Promise<{ site: PersonSite; remarks: string[] }> {
  const before = await siteOf(person.id);
  const next = await siteAfter(before, person, starting, c);
  try {
    await db().begin(async (tx) => {
      const keep = async (kind: "data" | "code", body: string) => {
        await tx`insert into person_site_versions (person_id, kind, body) values (${person.id}, ${kind}, ${body})`;
        await tx`delete from person_site_versions where person_id = ${person.id} and kind = ${kind} and id not in (
          select id from person_site_versions where person_id = ${person.id} and kind = ${kind} order by saved_at desc limit ${KEPT_VERSIONS})`;
      };
      if (before && JSON.stringify(before.data) !== JSON.stringify(next.data)) await keep("data", JSON.stringify(before.data));
      if (before?.code != null && before.code !== next.code) await keep("code", before.code);
      await tx`
        insert into person_sites (person_id, name, template_key, code, data, audience)
        values (${person.id}, ${next.name}, ${next.template_key}, ${next.code}, ${tx.json(next.data as never)}, ${next.audience})
        on conflict (person_id) do update set template_key = excluded.template_key, code = excluded.code, data = excluded.data,
          audience = excluded.audience, updated_at = now()`;
    });
  } catch (e) {
    if (e instanceof Error && /person_sites_name_key/.test(e.message)) throw new SiteError("That name is taken. Choose another.");
    throw e;
  }
  const template = next.template_key ? await templateByKey(next.template_key) : null;
  return { site: (await siteOf(person.id))!, remarks: template ? remarksOn(next.data, template.shape) : [] };
}

export type SiteVersion = { id: string; kind: "data" | "code"; saved_at: Date; size: number };
export const siteVersions = async (personId: string): Promise<SiteVersion[]> =>
  [...await db()<SiteVersion[]>`select id, kind, saved_at, length(body) as size from person_site_versions where person_id = ${personId} order by saved_at desc`];

/** Puts back an earlier version of the data or of the person's own code. */
export async function restoreVersion(person: { id: string; name: string }, versionId: string): Promise<boolean> {
  const [v] = await db()<{ kind: "data" | "code"; body: string }[]>`select kind, body from person_site_versions where person_id = ${person.id} and id = ${versionId}`;
  if (!v) return false;
  await saveSite(person, {}, v.kind === "data" ? { data: JSON.parse(v.body) } : { code: v.body });
  return true;
}

/**
 * Publishes the person's own code as a template others can follow. It carries the code and the
 * kinds of the data, never the data itself. The person can publish it again to change it.
 */
export async function publishTemplate(person: { id: string }, t: { key: string; name: string; purpose: string; sample?: unknown }): Promise<void> {
  const site = await siteOf(person.id);
  if (site?.code == null) throw new SiteError("Only a site with its own code can be published as a template. Branch from a template first.");
  if (!SITE_NAME.test(t.key)) throw new SiteError("A template's key is 2 to 30 lower-case letters, numbers or hyphens, starting with a letter.");
  if (!t.name.trim() || !t.purpose.trim()) throw new SiteError("A template needs a name and a sentence saying what it is for, so that others can find it.");
  const [existing] = await db()<{ author_id: string | null }[]>`select author_id from site_templates where key = ${t.key}`;
  if (existing && existing.author_id !== person.id) throw new SiteError(`There is already a template called "${t.key}". Choose another key.`);
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from site_templates where author_id = ${person.id}`;
  if (!existing && n >= MAX_OWN_TEMPLATES) throw new SiteError(`A person can publish at most ${MAX_OWN_TEMPLATES} templates. Withdraw one first.`);
  const sample = isObject(t.sample) ? t.sample : {};
  if (Buffer.byteLength(JSON.stringify(sample)) > 20_000) throw new SiteError("A template's sample can be at most 20 KB.");
  await db()`
    insert into site_templates (key, name, purpose, shape, sample, code, author_id)
    values (${t.key}, ${t.name.trim().slice(0, 60)}, ${t.purpose.trim().slice(0, 300)}, ${db().json(shapeOf(site.data) as never)}, ${db().json(sample as never)}, ${site.code}, ${person.id})
    on conflict (key) do update set name = excluded.name, purpose = excluded.purpose, shape = excluded.shape, sample = excluded.sample, code = excluded.code, updated_at = now()`;
  invalidate("site-template:");
}

/** Withdraws a template its author published. Sites that followed it fall back to the starter. */
export async function withdrawTemplate(personId: string, key: string): Promise<boolean> {
  const gone = await db()`delete from site_templates where key = ${key} and author_id = ${personId} and not ready_made returning key`;
  invalidate("site-template:");
  return gone.length > 0;
}

/** Whether this viewer may open the site. Its owner always may, to see it before anyone else does; so may a platform admin, who answers for what the installation hosts. */
export function canOpen(site: PersonSite, viewer: { personId: string | null; isMember: boolean; isPlatformAdmin?: boolean }): boolean {
  if (viewer.personId === site.person_id || viewer.isPlatformAdmin) return true;
  if (site.taken_down_at) return false;
  return site.audience === "everyone" || (site.audience === "members" && viewer.isMember);
}
