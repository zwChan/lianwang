import { withContext } from "@/lib/db";
import { getContext } from "@/lib/auth";
import { can, isChapterAdmin } from "@/lib/access";
import { audit } from "@/lib/audit";

/**
 * Everything a chapter wrote, as one JSON file: its site, its community and its members. A chapter can take its data and
 * leave at any time. Pictures are listed by address, not included; other people appear by name only, members with their email.
 */
export async function GET() {
  const ctx = await getContext();
  const person = ctx?.session?.person;
  if (!ctx || !person || !can(ctx.viewer, "chapter.export")) return new Response("not found", { status: 404 });
  const id = ctx.chapter.id;
  const data = await withContext({ chapterId: id, personId: person.id }, async (tx) => {
    await audit(tx, { chapterId: id, actorId: person.id, actorKind: isChapterAdmin(ctx.viewer) ? "admin" : "platform", action: "chapter.exported" });
    return {
      exported_at: new Date().toISOString(),
      chapter: { slug: ctx.chapter.slug, name: ctx.chapter.name, template: ctx.chapter.template, settings: ctx.chapter.settings },
      pages: await tx`select slug, title, html, status, show_in_nav, nav_order, updated_at from pages where chapter_id = ${id} order by nav_order`,
      news: await tx`select title, summary, cover_url, external_url, html, body_md, published_at from posts where chapter_id = ${id} order by published_at`,
      events: await tx`
        select e.id, e.title, e.starts_at, e.timezone, e.location, e.luma_url as signup_url, e.cover_url, e.summary, e.details_md, e.visibility,
               o.name as organiser, e.created_at,
               array(select p.name from event_attendees a join persons p on p.id = a.person_id where a.event_id = e.id order by a.created_at) as going
        from events e left join persons o on o.id = e.created_by where e.chapter_id = ${id} order by e.starts_at`,
      spaces: await tx`
        select slug, name, kind, body_md, max_audience, default_audience, admins_only from spaces where chapter_id = ${id} order by sort_order, name`,
      community_posts: await tx`
        select t.id, s.slug as space, p.name as author, t.title, t.body_md, t.images, t.audience, t.label, t.group_id, t.source_topic_id, t.source_event_id,
               t.pinned, t.resolved_at, t.created_at, t.updated_at
        from topics t join spaces s on s.id = t.space_id join persons p on p.id = t.author_id
        where t.chapter_id = ${id} and t.deleted_at is null order by t.created_at`,
      replies: await tx`
        select r.topic_id, r.event_id, p.name as author, r.body_md, r.created_at
        from replies r join persons p on p.id = r.author_id where r.chapter_id = ${id} and r.deleted_at is null order by r.created_at`,
      pictures: await tx`
        select '/files/' || substring(storage_key from '[^/]+$') as path,
               filename, content_type, size, in_library, created_at
        from assets where chapter_id = ${id} order by created_at`,
      members: await tx`
        select p.name, p.email, p.fields, p.tags, p.intro_md, m.role, m.status, m.joined_at, i.name as invited_by
        from memberships m join persons p on p.id = m.person_id left join persons i on i.id = m.invited_by
        where m.chapter_id = ${id} order by m.joined_at`,
    };
  });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${ctx.chapter.slug}-export.json"`,
      "Cache-Control": "no-store",
    },
  });
}
