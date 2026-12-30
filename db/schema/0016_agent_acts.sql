-- A connection now has one of three modes, chosen by its person:
--   read     the agent reads
--   prepare  it also prepares things, which wait until the person confirms on the site
--   act      it also posts, replies, organises, attends and deletes one own item, after asking its person
-- can_prepare stays for the previous version of the app and is dropped in a later release.
-- A connection may now last 30 days: a member who uses only their assistant should not
-- have to come back to the site every week.

alter table agent_connections add column mode text not null default 'read' check (mode in ('read', 'prepare', 'act'));
update agent_connections set mode = 'prepare' where can_prepare;
alter table agent_connections drop constraint agent_connections_expires_at_check;
alter table agent_connections add constraint agent_connections_expires_at_check check (expires_at <= now() + interval '30 days 1 minute');
