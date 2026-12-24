-- Muting was checked only by the chapter's own actions, so a muted member could still reply
-- through the global community and forward shared posts into the chapter that muted them.
-- The doorways now refuse both. Reading, and saying "I'm going", stay open to them.

create or replace function network_reply(p_topic uuid, p_event uuid, p_body text) returns uuid
  language plpgsql security definer set search_path = public as
$$
declare v_chapter uuid; v_id uuid;
begin
  if not is_active_member() then raise exception 'not a member' using errcode = 'insufficient_privilege'; end if;
  if exists (select 1 from memberships m where m.person_id = app_person_id() and m.status = 'active' and m.muted_at is not null) then
    raise exception 'muted' using errcode = 'insufficient_privilege';
  end if;
  if p_topic is not null then
    select t.chapter_id into v_chapter from topics t where t.id = p_topic and t.audience = 'network' and t.deleted_at is null;
  else
    select e.chapter_id into v_chapter from events e where e.id = p_event and e.visibility in ('public', 'network');
  end if;
  if v_chapter is null then raise exception 'not shared with all chapters' using errcode = 'insufficient_privilege'; end if;
  insert into replies (chapter_id, topic_id, event_id, author_id, body_md)
    values (v_chapter, p_topic, case when p_topic is null then p_event end, app_person_id(), p_body)
    returning id into v_id;
  if p_topic is not null then update topics set last_activity_at = now() where id = p_topic; end if;
  return v_id;
end $$;

create or replace function network_forward(p_topic uuid, p_event uuid, p_chapter uuid, p_comment text) returns uuid
  language plpgsql security definer set search_path = public as
$$
declare v_source_chapter uuid; v_space uuid; v_id uuid; v_muted boolean;
begin
  select m.muted_at is not null into v_muted from memberships m
    where m.chapter_id = p_chapter and m.person_id = app_person_id() and m.status = 'active';
  if v_muted is null then raise exception 'not a member of that chapter' using errcode = 'insufficient_privilege'; end if;
  if v_muted then raise exception 'muted' using errcode = 'insufficient_privilege'; end if;
  if p_topic is not null then
    select t.chapter_id into v_source_chapter from topics t
      where t.id = p_topic and t.audience = 'network' and t.deleted_at is null and t.source_topic_id is null and t.source_event_id is null;
  else
    select e.chapter_id into v_source_chapter from events e where e.id = p_event and e.visibility in ('public', 'network');
  end if;
  if v_source_chapter is null then raise exception 'not shared with all chapters' using errcode = 'insufficient_privilege'; end if;
  if v_source_chapter = p_chapter then raise exception 'already in this chapter' using errcode = 'check_violation'; end if;

  select t.id into v_id from topics t
    where t.chapter_id = p_chapter and t.deleted_at is null
      and ((p_topic is not null and t.source_topic_id = p_topic) or (p_topic is null and t.source_event_id = p_event));
  if v_id is not null then return v_id; end if;

  select s.id into v_space from spaces s where s.chapter_id = p_chapter and s.kind = 'posts' and not s.admins_only
    order by (s.slug = 'forum') desc, s.sort_order limit 1;
  if v_space is null then raise exception 'that chapter has no space for posts' using errcode = 'check_violation'; end if;

  -- Always local: the original is already in the global community.
  insert into topics (chapter_id, space_id, author_id, title, body_md, audience, source_topic_id, source_event_id)
    values (p_chapter, v_space, app_person_id(), '', coalesce(p_comment, ''), 'chapter',
            p_topic, case when p_topic is null then p_event end)
    returning id into v_id;
  return v_id;
end $$;
