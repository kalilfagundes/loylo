-- The stores of a program, where wallets show its passes.
-- Run with `bunx supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(17);

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.com'),
  ('00000000-0000-0000-0000-000000000002', 'member@example.com');

insert into public.programs (id, owner_id, name, background_color)
values (
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001', 'Corner Café', '#0f766e'
);

insert into public.program_members (program_id, user_id, role)
values (
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002', 'member'
);

-- Saves `locations` on the program, as its owner does from the dashboard.
create function pg_temp.save_locations(locations jsonb)
returns void
language sql
as $$
  update public.programs set locations = save_locations.locations
  where id = '10000000-0000-0000-0000-000000000001';
$$;

-- A valid store, with `changes` applied to it.
create function pg_temp.store(changes jsonb default '{}')
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'name', 'Main street',
    'latitude', 48.8566,
    'longitude', 2.3522,
    'message', 'Your coffee is around the corner.'
  ) || changes;
$$;

select is(
  (select locations from public.programs where id = '10000000-0000-0000-0000-000000000001'),
  '[]'::jsonb,
  'a new program has no stores'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select lives_ok(
  $$ select pg_temp.save_locations(jsonb_build_array(pg_temp.store())) $$,
  'the owner saves a store'
);

select throws_ok(
  $$ select pg_temp.save_locations(
    (select jsonb_agg(pg_temp.store()) from generate_series(1, 11))
  ) $$,
  '23514', null,
  'the owner cannot save more than 10 stores either'
);

reset role;

select is(
  (select locations -> 0 ->> 'message' from public.programs where id = '10000000-0000-0000-0000-000000000001'),
  'Your coffee is around the corner.',
  'the store is saved with its message'
);

select lives_ok(
  $$ select pg_temp.save_locations(
    (select jsonb_agg(pg_temp.store()) from generate_series(1, 10))
  ) $$,
  'a program has up to 10 stores'
);

select throws_ok(
  $$ select pg_temp.save_locations(
    (select jsonb_agg(pg_temp.store()) from generate_series(1, 11))
  ) $$,
  '23514', null,
  'wallets take at most 10 stores'
);

select throws_ok(
  $$ select pg_temp.save_locations(jsonb_build_array(pg_temp.store('{"latitude": 91}'))) $$,
  '23514', null,
  'a latitude off the globe is refused'
);

select throws_ok(
  $$ select pg_temp.save_locations(jsonb_build_array(pg_temp.store('{"message": ""}'))) $$,
  '23514', null,
  'every store has a message'
);

select throws_ok(
  $$ select pg_temp.save_locations(jsonb_build_array(pg_temp.store() - 'longitude')) $$,
  '23514', null,
  'every store has its coordinates'
);

select throws_ok(
  $$ select pg_temp.save_locations('{"name": "Main street"}') $$,
  '23514', null,
  'the stores are a list'
);

select throws_ok(
  $$ select pg_temp.save_locations(jsonb_build_array(pg_temp.store(jsonb_build_object('name', E'\t')))) $$,
  '23514', null,
  'a name of invisible spaces is refused, as the app refuses it'
);

select throws_ok(
  $$ select pg_temp.save_locations(jsonb_build_array(pg_temp.store(jsonb_build_object('message', E'Hi\u00a0')))) $$,
  '23514', null,
  'a message ending in a non-breaking space is refused'
);

select throws_ok(
  $$ select pg_temp.save_locations(jsonb_build_array(pg_temp.store('{"name": " Pituba"}'))) $$,
  '23514', null,
  'a name starting with a space is refused: the app saves it trimmed'
);

select lives_ok(
  $$ select pg_temp.save_locations(jsonb_build_array(
    pg_temp.store('{"name": "A", "message": "B"}'),
    pg_temp.store(jsonb_build_object('name', E'Main\nstreet', 'message', 'Two  spaces inside')),
    pg_temp.store(jsonb_build_object('name', repeat('🍕', 40), 'message', repeat('é', 60)))
  )) $$,
  'one-character, multi-line and 40-emoji texts are saved, as the app accepts them'
);

select is(
  (select jsonb_array_length(locations) from public.programs where id = '10000000-0000-0000-0000-000000000001'),
  3,
  'the three stores are saved'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}';

select lives_ok(
  $$ select pg_temp.save_locations('[]') $$,
  'a team member who is not an admin can try to change the stores'
);

reset role;

select isnt(
  (select locations from public.programs where id = '10000000-0000-0000-0000-000000000001'),
  '[]'::jsonb,
  'a team member who is not an admin cannot change the stores'
);

select * from finish();
rollback;
