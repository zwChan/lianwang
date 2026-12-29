-- A chapter's weekly email of what is new. An admin switches it on in the chapter's
-- settings (settings.weeklyEmail); weekly_sent_at is when it last went out or was last
-- found to have nothing to say. Each person can opt out.

alter table chapters add column weekly_sent_at timestamptz;
alter table persons add column notify_weekly boolean not null default true;
