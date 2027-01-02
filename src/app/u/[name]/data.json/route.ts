import { getContext } from "@/lib/auth";
import { canOpen, publicData, siteByName } from "@/lib/person-site";

export const dynamic = "force-dynamic";

/**
 * A personal site as data: what its person published, for anyone's agent to read without
 * reading a web page. Open to the same people as the site itself.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const ctx = await getContext();
  const site = await siteByName((await params).name);
  const viewer = { personId: ctx?.viewer.personId ?? null, isMember: Boolean(ctx?.viewer.isActiveMemberAnywhere || ctx?.viewer.isPlatformAdmin) };
  if (!ctx || !site || !canOpen(site, viewer)) return Response.json({ error: "There is no such site, or it is not open to you." }, { status: 404 });
  return Response.json(
    { owner: site.owner, template: site.template_key, updated: site.updated_at.toISOString(), data: publicData(site.data) },
    // A public site's data is anyone's to load, from any page. Anything narrower is never cached or shared.
    { headers: site.audience === "everyone" && !site.taken_down_at ? { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" } : { "Cache-Control": "private, no-store" } },
  );
}
