-- Return reminders: members who have not visited for the program's number of
-- days get one reminder, until their next visit.
-- Run with `bunx supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(13);

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000001', 'owner@example.com');

insert into public.programs (id, owner_id, name, background_color, reminder_days, reminder_message)
values (
  '10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000001', 'GEN Barber', '#0f766e',
  30, 'We miss you at GEN Barber!'
);

-- A member last seen `days` days ago, with an Apple and a Google pass.
create function pg_temp.member(id uuid, email text, days integer)
returns void
language sql
as $$
  insert into public.members (id, program_id, email, first_name, last_name)
  values (member.id, '10000000-0000-0000-0000-000000000001', member.email, 'Ada', 'Lovelace');
  update public.members
  set last_visit_at = now() - make_interval(days => member.days)
  where members.id = member.id;
  insert into public.wallet_passes (id, member_id, provider)
  values
    (gen_random_uuid(), member.id, 'apple'),
    (gen_random_uuid(), member.id, 'google');
$$;

select pg_temp.member('20000000-0000-0000-0000-000000000001', 'away@example.com', 31);

select results_eq(
  $$ select member_id, program_name, reminder, cardinality(apple_pass_ids), cardinality(google_pass_ids)
     from public.claim_due_reminders(10) $$,
  $$ values ('20000000-0000-0000-0000-000000000001'::uuid, 'GEN Barber', 'We miss you at GEN Barber!', 1, 1) $$,
  'a member away for longer than the program''s days is reminded, with their passes'
);

select is_empty(
  $$ select * from public.claim_due_reminders(10) $$,
  'a member is reminded once per absence'
);

select is(
  (select reminder from public.members where id = '20000000-0000-0000-0000-000000000001'),
  'We miss you at GEN Barber!',
  'the member''s passes show the reminder'
);

-- The next visit clears it, and starts a new absence.
update public.members set points = points + 10
where id = '20000000-0000-0000-0000-000000000001';

select ok(
  (select reminder is null and last_visit_at = now()
   from public.members where id = '20000000-0000-0000-0000-000000000001'),
  'a visit clears the reminder and counts as the last visit'
);

update public.members set reminder = 'Sent before'
where id = '20000000-0000-0000-0000-000000000001';
update public.members set points = points - 5
where id = '20000000-0000-0000-0000-000000000001';

select is(
  (select reminder from public.members where id = '20000000-0000-0000-0000-000000000001'),
  'Sent before',
  'removing points is not a visit'
);

update public.members set reminder = null, last_visit_at = now() - interval '29 days'
where id = '20000000-0000-0000-0000-000000000001';

select is_empty(
  $$ select * from public.claim_due_reminders(10) $$,
  'a member seen within the program''s days is not reminded'
);

-- Members without passes have nothing to show it on.
insert into public.members (id, program_id, email, first_name, last_name)
values ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'nopass@example.com', 'Ada', 'Lovelace');
update public.members set last_visit_at = now() - interval '90 days'
where id = '20000000-0000-0000-0000-000000000002';

select is_empty(
  $$ select * from public.claim_due_reminders(10) $$,
  'a member without passes is not reminded'
);

select pg_temp.member('20000000-0000-0000-0000-000000000003', 'third@example.com', 50);
select pg_temp.member('20000000-0000-0000-0000-000000000004', 'fourth@example.com', 60);

select results_eq(
  $$ select member_id from public.claim_due_reminders(1) $$,
  $$ values ('20000000-0000-0000-0000-000000000004'::uuid) $$,
  'a batch takes at most `max_members` members, the longest away first'
);

update public.programs set reminder_days = null
where id = '10000000-0000-0000-0000-000000000001';

select is_empty(
  $$ select * from public.claim_due_reminders(10) $$,
  'programs with reminders off remind nobody'
);

select throws_ok(
  $$ update public.programs set reminder_message = null
     where id = '10000000-0000-0000-0000-000000000001' and reminder_days is null;
     update public.programs set reminder_days = 30
     where id = '10000000-0000-0000-0000-000000000001' $$,
  '23514',
  null,
  'reminders cannot be on without a text'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

select lives_ok(
  $$ update public.programs set reminder_days = 45, reminder_message = 'Come back soon'
     where id = '10000000-0000-0000-0000-000000000001' $$,
  'the owner sets the reminder'
);

select throws_ok(
  $$ select * from public.claim_due_reminders(10) $$,
  '42501',
  null,
  'only the server claims reminders'
);

select throws_ok(
  $$ update public.members set reminder = null
     where id = '20000000-0000-0000-0000-000000000004' $$,
  '42501',
  null,
  'team members cannot change a reminder themselves'
);

reset role;

select * from finish();
rollback;
