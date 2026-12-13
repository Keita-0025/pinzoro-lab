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

-- ci smoke test
