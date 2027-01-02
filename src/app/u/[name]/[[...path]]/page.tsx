import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tr } from "@/i18n";
import { getContext } from "@/lib/auth";
import { getSiteLanguage } from "@/lib/language";
import { frameDocument } from "@/lib/page-html";
import { canOpen, codeFor, publicData, siteByName, siteHead } from "@/lib/person-site";
import { getHost, urlOn } from "@/lib/tenant";
import { requireSite } from "@/lib/guard";
import { withQuery } from "@/lib/guard";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/PageFrame";
import { Notice, flash } from "@/components/Notice";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { takeDownSiteAction } from "@/app/me/site/actions";

type Props = { params: Promise<{ name: string; path?: string[] }>; searchParams: Promise<Record<string, string | undefined>> };

async function open(name: string) {
  const ctx = await getContext();
  const site = await siteByName(name);
  const viewer = { personId: ctx?.viewer.personId ?? null, isMember: Boolean(ctx?.viewer.isActiveMemberAnywhere || ctx?.viewer.isPlatformAdmin), isPlatformAdmin: Boolean(ctx?.viewer.isPlatformAdmin) };
  return { site, viewer, allowed: Boolean(site && canOpen(site, viewer)) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site, allowed } = await open((await params).name);
  if (!site || !allowed) return {};
  const data = publicData(site.data);
  const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : undefined);
  return { title: text(data.name) ?? site.owner, description: text(data.line), robots: site.audience === "everyone" ? undefined : { index: false } };
}

/**
 * A member's personal site. Their code, or their template's, runs in the sealed frame and is
 * handed only the site's public data and the path; it draws everything under this address.
 */
export default async function PersonalSite({ params, searchParams }: Props) {
  await requireSite();
  const { name, path } = await params;
  const { site, viewer, allowed } = await open(name);
  if (!site) notFound();
  if (!allowed) {
    // Members only: someone not signed in is asked to, and comes back here.
    if (site.audience === "members" && !site.taken_down_at && !viewer.personId) redirect(withQuery("/signin", { next: `/u/${name}` }));
    notFound();
  }
  const { error, notice } = flash(await searchParams);
  const { lang } = await getSiteLanguage();
  const address = urlOn(await getHost(), `/u/${site.name}`);
  const doc = frameDocument(await codeFor(site), { lang }, siteHead(site, (path ?? []).map(decodeURIComponent).join("/"), address));
  const mine = viewer.personId === site.person_id;
  return (
    <div className="grid gap-3">
      <Notice error={error} notice={notice} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm muted" data-testid="site-owner">
        <span>{tr("site.personal_page_of", [site.owner])}</span>
        <span className="flex flex-wrap items-center gap-2">
          {mine && <a href="/me/site">{tr("site.change_my_site")}</a>}
          {viewer.isPlatformAdmin && (
            <form action={takeDownSiteAction}>
              <input type="hidden" name="name" value={site.name} />
              {site.taken_down_at && <input type="hidden" name="back" value="1" />}
              <ConfirmSubmit className="btn btn-sm btn-ghost" label={site.taken_down_at ? tr("site.put_back_up") : tr("site.take_down")} />
            </form>
          )}
        </span>
      </div>
      {(mine || viewer.isPlatformAdmin) && (site.taken_down_at || site.audience !== "everyone") && (
        <p className="notice notice-ok text-sm" data-testid="site-hidden">{site.taken_down_at ? tr("site.taken_down_only_you_see_it") : site.audience === "members" ? tr("site.only_members_see_it") : tr("site.only_you_see_it")}</p>
      )}
      <PageFrame doc={doc} title={site.owner} />
    </div>
  );
}
