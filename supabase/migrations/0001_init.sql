-- Liar's Dice schema (spec.md §7) — for the production Supabase deployment.
-- The local/dev build runs on the in-memory store (lib/server/store.ts) with
-- the same shapes; swap the store for Supabase clients to go multi-instance.

create table rooms (
  id             uuid primary key default gen_random_uuid(),
  code           text unique not null,          -- 4 chars, unambiguous alphabet (no 0/O/1/I)
  status         text not null default 'lobby', -- lobby | playing | finished
  settings       jsonb not null default '{}',   -- startingDice, wildOnes, spotOn, turnTimerSeconds, maxPlayers
  round_number   int  not null default 0,
  current_turn   uuid,                          -- players.id
  current_bid    jsonb,                         -- { quantity, face, playerId } | null
  last_result    jsonb,                         -- reveal payload of previous round (public)
  turn_deadline  timestamptz,
  winner_id      uuid,
  version        int  not null default 0,       -- optimistic lock
  created_at     timestamptz not null default now(),
  last_action_at timestamptz not null default now()
);

create table players (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references rooms(id) on delete cascade,
  name         text not null,
  seat         int  not null,                   -- turn order
  token_hash   text not null,                   -- sha256 of device token; NEVER exposed
  dice_count   int  not null default 5,
  is_host      boolean not null default false,
  is_spectator boolean not null default false,
  connected    boolean not null default true,
  disconnected_at timestamptz,
  unique (room_id, seat)
);

create table player_dice (                      -- 🔒 no anon access whatsoever
  room_id      uuid not null references rooms(id) on delete cascade,
  round_number int  not null,
  player_id    uuid not null references players(id) on delete cascade,
  dice         int[] not null,                  -- e.g. {3,3,6,1,4}
  primary key (room_id, round_number, player_id)
);

create table bids (                             -- public history / audit log
  id           bigint generated always as identity primary key,
  room_id      uuid not null references rooms(id) on delete cascade,
  round_number int  not null,
  player_id    uuid not null references players(id),
  quantity     int  not null,
  face         int  not null,
  created_at   timestamptz not null default now()
);

-- RLS: everything locked down; reads for anon only on public tables, no
-- client writes anywhere (all writes go through Route Handlers with the
-- service-role key).
alter table rooms       enable row level security;
alter table players     enable row level security;
alter table player_dice enable row level security;
alter table bids        enable row level security;

create policy "anon can read rooms"   on rooms   for select to anon using (true);
create policy "anon can read bids"    on bids    for select to anon using (true);
-- players is exposed to anon through a column-limited view (hides token_hash):
create view players_public with (security_invoker = off) as
  select id, room_id, name, seat, dice_count, is_host, is_spectator, connected
  from players;
grant select on players_public to anon;
-- player_dice: intentionally NO anon policies — service role only.

-- Realtime: publish public tables per room channel.
alter publication supabase_realtime add table rooms, bids;

-- Cleanup: drop rooms idle for 24h.
select cron.schedule(
  'liars-dice-room-cleanup',
  '17 * * * *',
  $$delete from rooms where last_action_at < now() - interval '24 hours'$$
);
