create table public.users (
  id uuid primary key default gen_random_uuid(),
  auth_provider text not null default 'supabase',
  auth_subject text not null unique,
  display_name text not null,
  friend_code text not null unique,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.users(id) on delete cascade,
  addressee_id uuid not null references public.users(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> addressee_id),
  constraint friendships_unique_pair unique (requester_id, addressee_id)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('local', 'online')),
  status text not null check (status in ('waiting', 'playing', 'finished')),
  invite_code text unique,
  host_user_id uuid not null references public.users(id) on delete restrict,
  settings_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create table public.session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  display_name text not null,
  seat_order integer not null check (seat_order >= 0),
  initial_chips integer not null default 0 check (initial_chips >= 0),
  added_chips integer not null default 0 check (added_chips >= 0),
  current_chips integer not null default 0,
  constraint session_participants_unique_seat unique (session_id, seat_order)
);

create table public.session_rounds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  game_type text not null,
  cycle_no integer not null check (cycle_no >= 1),
  round_no integer not null check (round_no >= 1),
  parent_participant_id uuid not null references public.session_participants(id) on delete restrict,
  result_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint session_rounds_unique_no unique (session_id, round_no)
);

create index idx_friendships_requester on public.friendships(requester_id);
create index idx_friendships_addressee on public.friendships(addressee_id);
create unique index idx_friendships_canonical_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index idx_sessions_host on public.sessions(host_user_id);
create index idx_session_participants_session on public.session_participants(session_id);
create index idx_session_participants_user on public.session_participants(user_id);
create index idx_session_rounds_session on public.session_rounds(session_id, round_no);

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

create policy users_insert_self on public.users
  for insert
  with check (auth_subject = auth.uid()::text);

create policy users_update_self on public.users
  for update
  using (auth_subject = auth.uid()::text)
  with check (auth_subject = auth.uid()::text);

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

create policy friendships_select_own on public.friendships
  for select
  using (
    requester_id = public.current_app_user_id()
    or addressee_id = public.current_app_user_id()
  );

create policy friendships_insert_requester on public.friendships
  for insert
  with check (requester_id = public.current_app_user_id());

create policy friendships_update_addressee on public.friendships
  for update
  using (addressee_id = public.current_app_user_id())
  with check (addressee_id = public.current_app_user_id());

create policy friendships_delete_own on public.friendships
  for delete
  using (
    requester_id = public.current_app_user_id()
    or addressee_id = public.current_app_user_id()
  );

create policy sessions_insert_host on public.sessions
  for insert
  with check (host_user_id = public.current_app_user_id());

create policy sessions_select_member on public.sessions
  for select
  using (
    host_user_id = public.current_app_user_id()
    or public.is_session_member(id)
  );

create policy sessions_update_host on public.sessions
  for update
  using (host_user_id = public.current_app_user_id())
  with check (host_user_id = public.current_app_user_id());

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

create policy session_participants_insert_host on public.session_participants
  for insert
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_participants.session_id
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

create policy session_participants_update_host on public.session_participants
  for update
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_participants.session_id
        and s.host_user_id = public.current_app_user_id()
    )
  );

create policy session_rounds_select_member on public.session_rounds
  for select
  using (public.is_session_member(session_id));

create policy session_rounds_insert_host on public.session_rounds
  for insert
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_rounds.session_id
        and s.host_user_id = public.current_app_user_id()
    )
  );
