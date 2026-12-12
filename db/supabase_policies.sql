create or replace function public.current_app_user_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select id from public.users where auth_subject = auth.uid()::text limit 1;
$$;

create or replace function public.is_session_member(target_session_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.session_participants sp
    where sp.session_id = target_session_id
      and sp.user_id = public.current_app_user_id()
  );
$$;

alter table public.users enable row level security;
alter table public.friendships enable row level security;
alter table public.sessions enable row level security;
alter table public.session_participants enable row level security;
alter table public.session_rounds enable row level security;

drop policy if exists users_insert_self on public.users;
create policy users_insert_self on public.users
  for insert
  with check (auth_subject = auth.uid()::text);

drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users
  for update
  using (auth_subject = auth.uid()::text)
  with check (auth_subject = auth.uid()::text);

drop policy if exists users_select_visible on public.users;
create policy users_select_visible on public.users
  for select
  using (
    auth_subject = auth.uid()::text
    or exists (
      select 1 from public.friendships f
      where (f.requester_id = users.id and f.addressee_id = public.current_app_user_id())
         or (f.addressee_id = users.id and f.requester_id = public.current_app_user_id())
    )
    or exists (
      select 1 from public.session_participants sp
      where sp.user_id = users.id
        and public.is_session_member(sp.session_id)
    )
  );

drop policy if exists friendships_select_own on public.friendships;
create policy friendships_select_own on public.friendships
  for select
  using (
    requester_id = public.current_app_user_id()
    or addressee_id = public.current_app_user_id()
  );

drop policy if exists friendships_insert_requester on public.friendships;
create policy friendships_insert_requester on public.friendships
  for insert
  with check (requester_id = public.current_app_user_id());

drop policy if exists friendships_update_addressee on public.friendships;
create policy friendships_update_addressee on public.friendships
  for update
  using (addressee_id = public.current_app_user_id())
  with check (addressee_id = public.current_app_user_id());

drop policy if exists friendships_delete_own on public.friendships;
create policy friendships_delete_own on public.friendships
  for delete
  using (
    requester_id = public.current_app_user_id()
    or addressee_id = public.current_app_user_id()
  );

drop policy if exists sessions_insert_host on public.sessions;
create policy sessions_insert_host on public.sessions
  for insert
  with check (host_user_id = public.current_app_user_id());

drop policy if exists sessions_select_member on public.sessions;
create policy sessions_select_member on public.sessions
  for select
  using (
    host_user_id = public.current_app_user_id()
    or public.is_session_member(id)
  );

drop policy if exists sessions_update_host on public.sessions;
create policy sessions_update_host on public.sessions
  for update
  using (host_user_id = public.current_app_user_id())
  with check (host_user_id = public.current_app_user_id());

drop policy if exists session_participants_select_member on public.session_participants;
create policy session_participants_select_member on public.session_participants
  for select
  using (
    public.is_session_member(session_id)
    or exists (
      select 1 from public.sessions s
      where s.id = session_participants.session_id
        and s.host_user_id = public.current_app_user_id()
    )
  );

drop policy if exists session_participants_insert_host on public.session_participants;
create policy session_participants_insert_host on public.session_participants
  for insert
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_participants.session_id
        and s.host_user_id = public.current_app_user_id()
    )
  );

drop policy if exists session_participants_update_host on public.session_participants;
create policy session_participants_update_host on public.session_participants
  for update
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_participants.session_id
        and s.host_user_id = public.current_app_user_id()
    )
  );

drop policy if exists session_rounds_select_member on public.session_rounds;
create policy session_rounds_select_member on public.session_rounds
  for select
  using (public.is_session_member(session_id));

drop policy if exists session_rounds_insert_host on public.session_rounds;
create policy session_rounds_insert_host on public.session_rounds
  for insert
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_rounds.session_id
        and s.host_user_id = public.current_app_user_id()
    )
  );

create or replace function public.join_session_by_invite_code(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user public.users%rowtype;
  v_session public.sessions%rowtype;
  v_next_seat integer;
  v_initial_chips integer;
begin
  select * into v_user
  from public.users
  where auth_subject = auth.uid()::text
  limit 1;

  if v_user.id is null then
    raise exception 'USER_NOT_FOUND';
  end if;

  select * into v_session
  from public.sessions
  where invite_code = upper(trim(p_invite_code))
    and status = 'waiting'
  limit 1;

  if v_session.id is null then
    raise exception 'SESSION_NOT_FOUND';
  end if;

  if exists (
    select 1 from public.session_participants
    where session_id = v_session.id
      and user_id = v_user.id
  ) then
    return v_session.id;
  end if;

  select coalesce(max(seat_order), -1) + 1 into v_next_seat
  from public.session_participants
  where session_id = v_session.id;

  v_initial_chips := coalesce((v_session.settings_json ->> 'initialChips')::integer, 1000);

  insert into public.session_participants (
    session_id, user_id, display_name, seat_order, initial_chips, added_chips, current_chips
  ) values (
    v_session.id, v_user.id, v_user.display_name, v_next_seat, v_initial_chips, 0, v_initial_chips
  );

  return v_session.id;
end;
$$;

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
