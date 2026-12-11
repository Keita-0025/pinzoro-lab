create or replace function public.send_friend_request_by_code(p_friend_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid;
  v_target uuid;
  v_friendship_id uuid;
begin
  v_me := public.current_app_user_id();
  if v_me is null then
    raise exception 'USER_NOT_FOUND';
  end if;

  select id into v_target
  from public.users
  where friend_code = upper(trim(p_friend_code))
  limit 1;

  if v_target is null then
    raise exception 'FRIEND_CODE_NOT_FOUND';
  end if;

  if v_target = v_me then
    raise exception 'CANNOT_ADD_SELF';
  end if;

  select id into v_friendship_id
  from public.friendships
  where (requester_id = v_me and addressee_id = v_target)
     or (requester_id = v_target and addressee_id = v_me)
  limit 1;

  if v_friendship_id is not null then
    return v_friendship_id;
  end if;

  insert into public.friendships (requester_id, addressee_id, status)
  values (v_me, v_target, 'pending')
  returning id into v_friendship_id;

  return v_friendship_id;
end;
$$;
