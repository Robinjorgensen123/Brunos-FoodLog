alter table public.dogs
  add column if not exists breed text,
  add column if not exists weight_kg numeric(6, 2)
    check (weight_kg is null or weight_kg > 0);

create table if not exists public.dog_logs (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.dogs (id) on delete cascade,
  event_type text not null check (
    event_type in ('meal', 'treat', 'stool', 'ingestion', 'behavior')
  ),
  event_at timestamptz not null,
  food_name text,
  amount numeric(10, 2) check (amount is null or amount > 0),
  amount_unit text,
  accessories text,
  stool_consistency text,
  stool_color text,
  description text,
  notes text,
  created_at timestamptz not null default now(),
  check (
    (event_type = 'meal' and food_name is not null and amount is not null)
    or (event_type = 'treat' and description is not null and amount is not null)
    or (
      event_type = 'stool'
      and stool_consistency is not null
      and stool_color is not null
    )
    or (event_type in ('ingestion', 'behavior') and description is not null)
  )
);

create index if not exists dog_logs_dog_event_at_idx
  on public.dog_logs (dog_id, event_at desc);

alter table public.dog_logs enable row level security;

grant select, insert on table public.dog_logs to authenticated;

drop policy if exists "Users can read their own dog logs" on public.dog_logs;
create policy "Users can read their own dog logs"
  on public.dog_logs for select
  to authenticated
  using (
    exists (
      select 1
      from public.dogs
      where dogs.id = dog_logs.dog_id
        and dogs.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can create their own dog logs" on public.dog_logs;
create policy "Users can create their own dog logs"
  on public.dog_logs for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.dogs
      where dogs.id = dog_logs.dog_id
        and dogs.user_id = (select auth.uid())
    )
  );
