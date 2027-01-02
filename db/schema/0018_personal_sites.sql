-- A personal site for each member: shared templates (code) and one record of data per person.
-- Nothing is built or stored as files: on each visit the code is sent in a sealed frame and
-- handed the person's public data. These are global tables, like persons: a person is not a chapter's.

create table site_templates (
  key         text primary key check (key ~ '^[a-z][a-z0-9-]{1,29}$'),
  name        text not null,
  purpose     text not null default '',
  -- The shape of the data this template draws, and a made-up example of it. Never a person's own data.
  shape       jsonb not null default '{}',
  sample      jsonb not null default '{}',
  code        text not null,
  -- Ready-made templates come from files in templates/sites and are rewritten on every release.
  ready_made  boolean not null default false,
  author_id   uuid references persons (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table person_sites (
  person_id      uuid primary key references persons (id) on delete cascade,
  -- The name in the address: /u/<name>.
  name           text not null unique check (name ~ '^[a-z][a-z0-9-]{1,29}$'),
  -- The template the site follows, or null when the person branched and has code of their own.
  template_key   text references site_templates (key) on delete set null,
  code           text,
  data           jsonb not null default '{}',
  audience       text not null default 'everyone' check (audience in ('everyone', 'members', 'nobody')),
  taken_down_at  timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Earlier data or own code, so a person can go back. The app keeps the newest ten of each.
create table person_site_versions (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references persons (id) on delete cascade,
  kind       text not null check (kind in ('data', 'code')),
  body       text not null,
  saved_at   timestamptz not null default now()
);
create index person_site_versions_idx on person_site_versions (person_id, kind, saved_at desc);

alter table agent_items drop constraint agent_items_kind_check;
alter table agent_items add constraint agent_items_kind_check
  check (kind in ('post', 'reply', 'event', 'going', 'page', 'news', 'language', 'site'));
