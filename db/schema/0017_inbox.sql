-- What is addressed to one person in one chapter: a reply to their post, a mention, a
-- message, a notice. Their agent reads it, and an email goes out at most once until they
-- have looked.

create table inbox_items (
  id              uuid primary key default gen_random_uuid(),
  chapter_id      uuid not null references chapters (id) on delete cascade,
  person_id       uuid not null references persons (id) on delete cascade,
  kind            text not null check (kind in ('reply', 'mention', 'message', 'notice')),
  from_person_id  uuid references persons (id) on delete set null,
  from_admin      boolean not null default false,
  -- reply, mention: the post's or event's title.  notice: a code for what happened.
  title           text not null default '',
  -- message: its text.  notice: what the code is about, such as a post's title.
  body            text not null default '',
  -- A path on the chapter's own site.
  link            text not null default '',
  created_at      timestamptz not null default now()
);
create index inbox_items_person_idx on inbox_items (chapter_id, person_id, created_at desc);

alter table inbox_items enable row level security;
create policy chapter_isolation on inbox_items for all using (chapter_id = app_chapter_id()) with check (chapter_id = app_chapter_id());
-- It holds private messages, so the database itself shows a person only their own.
-- Anyone in the chapter can add an item for a neighbour; nobody can read one that is not theirs.
create policy own_inbox on inbox_items as restrictive for select using (person_id = app_person_id());

alter table memberships add column inbox_seen_at timestamptz;
alter table memberships add column inbox_emailed_at timestamptz;

alter table persons add column allow_messages boolean not null default true;
-- The address of the person's own agent, which they choose to show on their profile so that
-- other members' agents can reach it directly. The site shows it and never calls it.
alter table persons add column agent_url text;

-- A reply written from another chapter, through the global community, is stored in the
-- post's home chapter. This adds the author's or organiser's inbox item there, and says
-- whose inbox it was so the server can deliver it. It replaces reply_recipient, which is
-- left in place for the previous version of the app.
create function inbox_reply_item(p_topic uuid, p_event uuid) returns table (chapter_id uuid, person_id uuid)
  language plpgsql security definer set search_path = public as
$$
begin
  if not is_active_member() then return; end if;
  return query
  with target as (
    select t.chapter_id, t.author_id as person_id, t.title, '/community/t/' || t.id as link
      from topics t where p_topic is not null and t.id = p_topic and t.deleted_at is null
        and (t.chapter_id = app_chapter_id() or t.audience = 'network')
    union all
    select e.chapter_id, e.created_by, e.title, '/community/e/' || e.id
      from events e where p_event is not null and e.id = p_event
        and (e.chapter_id = app_chapter_id() or e.visibility <> 'members')
  )
  insert into inbox_items (chapter_id, person_id, kind, from_person_id, title, link)
  select g.chapter_id, g.person_id, 'reply', app_person_id(), g.title, g.link
    from target g where g.person_id is not null and g.person_id <> app_person_id()
  returning inbox_items.chapter_id, inbox_items.person_id;
end
$$;
revoke all on function inbox_reply_item(uuid, uuid) from public;
grant execute on function inbox_reply_item(uuid, uuid) to app_user;

-- How many messages the person has sent in this chapter in the last day. They cannot
-- count them themselves, because they cannot read what is in someone else's inbox.
create function inbox_sent_today() returns integer
  language sql stable security definer set search_path = public as
$$
  select count(*)::int from inbox_items
  where chapter_id = app_chapter_id() and from_person_id = app_person_id() and kind = 'message' and created_at > now() - interval '1 day'
$$;
revoke all on function inbox_sent_today() from public;
grant execute on function inbox_sent_today() to app_user;
