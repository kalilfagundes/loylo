-- Stamp cards of any size between 3 and 20, chosen when the program is created.
-- Run with `bunx supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(13);

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000001', 'owner@example.com');

-- A stamp program with a card of `size` stamps, as the app creates it.
create function pg_temp.create_stamp_program(id uuid, size smallint, initial smallint default 0)
returns void
language sql
as $$
  insert into public.programs (
    id, owner_id, name, background_color, kind, stamp_card_size,
    initial_stamps, stamp_reward, stamp_icon, stamp_images_path
  )
  values (
    id, '00000000-0000-0000-0000-000000000001', 'Corner Café', '#0f766e',
    'stamps', size, initial, 'A free coffee', 'cup', 'owner/stamps'
  );
$$;

select lives_ok(
  $$ select pg_temp.create_stamp_program('10000000-0000-0000-0000-000000000006', 6::smallint) $$,
  'a program can use a card of 6 stamps'
);

select throws_ok(
  $$ select pg_temp.create_stamp_program('10000000-0000-0000-0000-000000000002', 2::smallint) $$,
  '23514', null,
  'a card of 2 stamps is refused'
);

select throws_ok(
  $$ select pg_temp.create_stamp_program('10000000-0000-0000-0000-000000000021', 21::smallint) $$,
  '23514', null,
  'a card of 21 stamps is refused'
);

select throws_ok(
  $$ select pg_temp.create_stamp_program('10000000-0000-0000-0000-000000000066', 6::smallint, 6::smallint) $$,
  '23514', null,
  'welcome stamps cannot fill the card'
);

select ok(
  has_column_privilege('authenticated', 'public.programs', 'stamp_card_size', 'INSERT')
  and not has_column_privilege('authenticated', 'public.programs', 'stamp_card_size', 'UPDATE'),
  'merchants choose the card size on creation only'
);

insert into public.members (id, program_id, email, first_name, last_name)
values (
  '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000006',
  'jane@example.com', 'Jane', 'Doe'
);

select is(
  (select stamps from public.add_stamps('20000000-0000-0000-0000-000000000001', 5)),
  5::smallint,
  'stamps add up on a card of 6'
);

select throws_ok(
  $$ select * from public.add_stamps('20000000-0000-0000-0000-000000000001', 2) $$,
  'LY004', 'Only 1 stamps fit on the card',
  'stamps beyond the card size are refused'
);

select is(
  (select stamps from public.add_stamps('20000000-0000-0000-0000-000000000001', 1)),
  6::smallint,
  'the sixth stamp fills the card'
);

select results_eq(
  $$ select stamps, reward_given from public.add_stamps('20000000-0000-0000-0000-000000000001', 1) $$,
  $$ values (1::smallint, true) $$,
  'a stamp on a full card of 6 gives the reward and starts a new card'
);

-- Larger cards than the original 10 hold all their stamps.
select pg_temp.create_stamp_program('10000000-0000-0000-0000-000000000015', 15::smallint);

insert into public.members (id, program_id, email, first_name, last_name)
values (
  '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000015',
  'john@example.com', 'John', 'Smith'
);

select is(
  (select stamps from public.add_stamps('20000000-0000-0000-0000-000000000002', 15)),
  15::smallint,
  'a card of 15 holds 15 stamps'
);

select throws_ok(
  $$ update public.members set stamps = 16 where id = '20000000-0000-0000-0000-000000000002' $$,
  '23514', null,
  'a direct update cannot put more stamps on a card than its size'
);

select throws_ok(
  $$ update public.members set stamps = 7 where id = '20000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'a direct update is checked against the program''s own size, not the largest one'
);

select throws_ok(
  $$ select * from public.add_stamps('20000000-0000-0000-0000-00000000dead', 500) $$,
  '22023', null,
  'a count beyond any card is refused, even for an unknown member'
);

select * from finish();
rollback;
