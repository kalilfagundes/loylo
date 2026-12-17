-- Return reminders: members who have not visited for the program's number of
-- days get one reminder, until their next visit.
-- Run with `bunx supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(33);

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.com'),
  ('00000000-0000-0000-0000-000000000002', 'member@example.com');

insert into public.programs (id, owner_id, name, background_color, reminder_days, reminder_message)
values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
   'GEN Barber', '#0f766e', 30, 'We miss you at GEN Barber!'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001',
   'GEN Podologia', '#0f766e', null, null);

insert into public.programs (
  id, owner_id, name, background_color, kind, stamp_reward, stamp_icon,
  stamp_images_path, reminder_days, reminder_message
)
values (
  '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001',
  'GEN Beauty', '#0f766e', 'stamps', 'A free nail polish', 'star',
  'stamps/1', 30, 'Come back to GEN Beauty'
);

insert into public.program_members (program_id, user_id, role)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'member');

-- A member of `program_id` last seen `days` days ago, with a pass in each of
-- `providers`, installed unless `installed` is false. Each Apple pass is on
-- `devices` devices, and has the reminder field unless `fresh` is false.
create function pg_temp.member(
  id uuid,
  program_id uuid,
  days integer,
  providers public.wallet_provider[] default '{apple,google}',
  installed boolean default true,
  devices integer default 1,
  fresh boolean default true
)
returns void
language plpgsql
as $$
declare
  provider public.wallet_provider;
  pass_id uuid;
  device_id uuid;
begin
  insert into public.members (id, program_id, email, first_name, last_name)
  values (member.id, member.program_id, member.id || '@example.com', 'Ada', 'Lovelace');
  update public.members
  set last_visit_at = now() - make_interval(days => member.days)
  where members.id = member.id;

  foreach provider in array member.providers loop
    insert into public.wallet_passes (member_id, provider, installed_at, reminder_field)
    values (
      member.id, provider,
      case when member.installed then now() - make_interval(days => member.days) end,
      provider = 'apple' and member.fresh
    )
    returning wallet_passes.id into pass_id;
    if provider = 'apple' then
      for _ in 1..member.devices loop
        insert into public.apple_devices (device_library_identifier, push_token)
        values (md5(random()::text), md5(random()::text))
        returning apple_devices.id into device_id;
        insert into public.apple_registrations (device_id, pass_id)
        values (device_id, pass_id);
      end loop;
    end if;
  end loop;
end;
$$;

create function pg_temp.passes(member_id uuid, provider public.wallet_provider)
returns uuid[]
language sql
as $$
  select coalesce(array_agg(id order by id), '{}') from public.wallet_passes
  where wallet_passes.member_id = passes.member_id and wallet_passes.provider = passes.provider;
$$;

-- Claiming ---------------------------------------------------------------------------

select pg_temp.member('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 31);

alter table public.members disable trigger members_set_updated_at;
update public.members set updated_at = now() - interval '1 day';
alter table public.members enable trigger members_set_updated_at;

select results_eq(
  $$ select member_id, program_name, reminder, apple_pass_ids, google_pass_ids
     from public.claim_due_reminders(40) $$,
  $$ values (
    '20000000-0000-0000-0000-000000000001'::uuid, 'GEN Barber', 'We miss you at GEN Barber!',
    pg_temp.passes('20000000-0000-0000-0000-000000000001', 'apple'),
    pg_temp.passes('20000000-0000-0000-0000-000000000001', 'google')
  ) $$,
  'a member away for longer than the program''s days is reminded, with each wallet''s passes'
);

select is(
  (select reminder from public.members where id = '20000000-0000-0000-0000-000000000001'),
  'We miss you at GEN Barber!',
  'the member''s passes show the reminder'
);

select is(
  (select updated_at from public.members where id = '20000000-0000-0000-0000-000000000001'),
  now(),
  'the reminder marks the member''s passes as updated, for Apple devices'
);

select is_empty(
  $$ select * from public.claim_due_reminders(40) $$,
  'a member is reminded once per absence'
);

-- Visits -----------------------------------------------------------------------------

update public.members set points = points + 10
where id = '20000000-0000-0000-0000-000000000001';

select ok(
  (select reminder is null and last_visit_at = now()
   from public.members where id = '20000000-0000-0000-0000-000000000001'),
  'getting points is a visit: it clears the reminder and counts as the last visit'
);

update public.members set reminder = 'Sent before', last_visit_at = now() - interval '40 days'
where id = '20000000-0000-0000-0000-000000000001';
update public.members set points = points - 5
where id = '20000000-0000-0000-0000-000000000001';

select is(
  (select reminder from public.members where id = '20000000-0000-0000-0000-000000000001'),
  'Sent before',
  'removing points is not a visit'
);

select pg_temp.member('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 40);
update public.members set reminder = 'Sent before'
where id = '20000000-0000-0000-0000-000000000002';
update public.members set stamps = stamps + 1
where id = '20000000-0000-0000-0000-000000000002';

select is(
  (select reminder from public.members where id = '20000000-0000-0000-0000-000000000002'),
  null,
  'getting a stamp is a visit'
);

update public.members set reminder = 'Sent before'
where id = '20000000-0000-0000-0000-000000000002';
update public.members set stamps = stamps - 1
where id = '20000000-0000-0000-0000-000000000002';

select is(
  (select reminder from public.members where id = '20000000-0000-0000-0000-000000000002'),
  'Sent before',
  'removing stamps is not a visit'
);

-- A full card's reward, with the visit's stamps filling the new card again.
update public.members set stamps = 10
where id = '20000000-0000-0000-0000-000000000002';
update public.members set reminder = 'Sent before'
where id = '20000000-0000-0000-0000-000000000002';
update public.members set stamp_rewards = stamp_rewards + 1, stamps = 10
where id = '20000000-0000-0000-0000-000000000002';

select is(
  (select reminder from public.members where id = '20000000-0000-0000-0000-000000000002'),
  null,
  'getting a reward is a visit, even when the stamps end where they were'
);

-- Who is due ---------------------------------------------------------------------------

delete from public.members;

select pg_temp.member('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 90);
select pg_temp.member('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 90, installed => false);
select pg_temp.member('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 90, '{}');
select pg_temp.member('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000003', 90);
update public.wallet_passes set uninstalled_at = now()
where member_id = '20000000-0000-0000-0000-000000000003';
select pg_temp.member('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', 29);

select is_empty(
  $$ select * from public.claim_due_reminders(40) $$,
  'nobody is reminded: seen recently, passes not or no longer installed, no passes, or reminders off'
);

select pg_temp.member('20000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000001', 31, '{google}');

select results_eq(
  $$ select member_id, apple_pass_ids, cardinality(google_pass_ids) from public.claim_due_reminders(40) $$,
  $$ values ('20000000-0000-0000-0000-000000000008'::uuid, '{}'::uuid[], 1) $$,
  'a member with only a Google pass has no Apple passes to notify'
);

select pg_temp.member('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', 60, '{google}');
update public.wallet_passes set installed_at = now()
where member_id = '20000000-0000-0000-0000-000000000009';

select is_empty(
  $$ select * from public.claim_due_reminders(40) $$,
  'adding the card again restarts the absence'
);

-- Apple passes without the reminder field ------------------------------------------------

delete from public.members;

select pg_temp.member('20000000-0000-0000-0000-000000000051', '10000000-0000-0000-0000-000000000001', 60, fresh => false);

-- The device already has the pass's latest version, from yesterday.
alter table public.members disable trigger members_set_updated_at;
alter table public.programs disable trigger programs_set_updated_at;
update public.members set updated_at = now() - interval '1 day';
update public.programs set updated_at = now() - interval '1 day';
update public.wallet_passes set created_at = now() - interval '1 day';
alter table public.members enable trigger members_set_updated_at;
alter table public.programs enable trigger programs_set_updated_at;

select results_eq(
  $$ select member_id, prepare, apple_pass_ids, google_pass_ids from public.claim_due_reminders(40) $$,
  $$ values (
    '20000000-0000-0000-0000-000000000051'::uuid, true,
    pg_temp.passes('20000000-0000-0000-0000-000000000051', 'apple'), '{}'::uuid[]
  ) $$,
  'an Apple pass without the reminder field is downloaded again first'
);

select ok(
  (select reminder is null from public.members where id = '20000000-0000-0000-0000-000000000051')
  and (select reminder_field_requested_at = now() from public.wallet_passes
       where member_id = '20000000-0000-0000-0000-000000000051' and provider = 'apple'),
  'the member waits for the download, not reminded yet'
);

select ok(
  exists (
    select 1
    from public.wallet_passes
    join public.apple_registrations on apple_registrations.pass_id = wallet_passes.id
    join public.apple_devices on apple_devices.id = apple_registrations.device_id
    cross join lateral public.list_apple_device_passes(
      apple_devices.device_library_identifier, now() - interval '1 hour'
    ) as updated
    where wallet_passes.member_id = '20000000-0000-0000-0000-000000000051'
      and updated.serial_number = wallet_passes.serial_number
  ),
  'its devices see a new version of the pass, to download'
);

select is_empty(
  $$ select * from public.claim_due_reminders(40) $$,
  'devices get a day to download the pass'
);

update public.wallet_passes set reminder_field = true
where member_id = '20000000-0000-0000-0000-000000000051' and provider = 'apple';

select results_eq(
  $$ select member_id, prepare from public.claim_due_reminders(40) $$,
  $$ values ('20000000-0000-0000-0000-000000000051'::uuid, false) $$,
  'once the pass is downloaded, the member is reminded'
);

select pg_temp.member('20000000-0000-0000-0000-000000000052', '10000000-0000-0000-0000-000000000001', 60, fresh => false);
update public.wallet_passes set reminder_field_requested_at = now() - interval '25 hours'
where member_id = '20000000-0000-0000-0000-000000000052' and provider = 'apple';

select results_eq(
  $$ select member_id, prepare from public.claim_due_reminders(40) $$,
  $$ values ('20000000-0000-0000-0000-000000000052'::uuid, false) $$,
  'a device that does not download the pass within a day does not hold the reminder back'
);

delete from public.members;

-- Preparing costs 2 requests (the Apple devices), not 3 with the Google pass.
select pg_temp.member('20000000-0000-0000-0000-000000000053', '10000000-0000-0000-0000-000000000001', 60, devices => 2, fresh => false);
select pg_temp.member('20000000-0000-0000-0000-000000000054', '10000000-0000-0000-0000-000000000001', 50, '{google}');

select results_eq(
  $$ select member_id, prepare from public.claim_due_reminders(3) order by member_id $$,
  $$ values ('20000000-0000-0000-0000-000000000053'::uuid, true), ('20000000-0000-0000-0000-000000000054'::uuid, false) $$,
  'preparing a member costs only the passes downloaded again'
);

-- Batches --------------------------------------------------------------------------------

delete from public.members;

select pg_temp.member('20000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001', 60, '{google}');
select pg_temp.member('20000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000001', 50, '{google}');
select pg_temp.member('20000000-0000-0000-0000-000000000013', '10000000-0000-0000-0000-000000000002', 40, '{google}');

select results_eq(
  $$ select member_id from public.claim_due_reminders(2) order by member_id $$,
  $$ values ('20000000-0000-0000-0000-000000000011'::uuid), ('20000000-0000-0000-0000-000000000013'::uuid) $$,
  'programs take turns, each with its members away the longest first'
);

select results_eq(
  $$ select member_id from public.claim_due_reminders(2) $$,
  $$ values ('20000000-0000-0000-0000-000000000012'::uuid) $$,
  'the next batch takes the members left'
);

delete from public.members;

-- 3 Apple devices and a Google pass: 4 requests.
select pg_temp.member('20000000-0000-0000-0000-000000000021', '10000000-0000-0000-0000-000000000001', 60, devices => 3);
select pg_temp.member('20000000-0000-0000-0000-000000000022', '10000000-0000-0000-0000-000000000001', 50, '{google}');

select results_eq(
  $$ select member_id from public.claim_due_reminders(3) $$,
  $$ values ('20000000-0000-0000-0000-000000000021'::uuid) $$,
  'a member whose requests exceed the batch still goes first, alone'
);

select results_eq(
  $$ select member_id from public.claim_due_reminders(1) $$,
  $$ values ('20000000-0000-0000-0000-000000000022'::uuid) $$,
  'members are taken while their requests fit'
);

delete from public.members;

select pg_temp.member('20000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-000000000001', 60, '{google}');
select pg_temp.member('20000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-000000000001', 50, devices => 2);

select results_eq(
  $$ select member_id from public.claim_due_reminders(3) $$,
  $$ values ('20000000-0000-0000-0000-000000000031'::uuid) $$,
  'a member who does not fit waits for the next batch'
);

-- Settings and permissions -----------------------------------------------------------------

select throws_ok(
  $$ update public.programs set reminder_message = null
     where id = '10000000-0000-0000-0000-000000000001' $$,
  '23514',
  null,
  'reminders cannot be on without a text'
);

select ok(
  not has_function_privilege('authenticated', 'public.claim_due_reminders(integer)', 'execute')
  and not has_function_privilege('anon', 'public.claim_due_reminders(integer)', 'execute'),
  'only the server claims reminders'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}';

update public.programs set reminder_days = 7
where id = '10000000-0000-0000-0000-000000000001';

reset role;

select is(
  (select reminder_days from public.programs where id = '10000000-0000-0000-0000-000000000001'),
  30::smallint,
  'a team member who is not an admin cannot change the reminder'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

update public.programs set reminder_days = 45, reminder_message = 'Come back soon'
where id = '10000000-0000-0000-0000-000000000001';

select throws_ok(
  $$ update public.members set reminder = null
     where id = '20000000-0000-0000-0000-000000000031' $$,
  '42501',
  null,
  'admins cannot change a member''s reminder themselves'
);

select throws_ok(
  $$ update public.wallet_passes set reminder_field = true
     where member_id = '20000000-0000-0000-0000-000000000031' $$,
  '42501',
  null,
  'admins cannot mark a pass as having the reminder field'
);

select throws_ok(
  $$ update public.members set last_visit_at = now()
     where id = '20000000-0000-0000-0000-000000000031' $$,
  '42501',
  null,
  'admins cannot change a member''s last visit themselves'
);

reset role;

select results_eq(
  $$ select reminder_days, reminder_message from public.programs
     where id = '10000000-0000-0000-0000-000000000001' $$,
  $$ values (45::smallint, 'Come back soon') $$,
  'an admin sets the reminder'
);

select is(
  (select reminder from public.members where id = '20000000-0000-0000-0000-000000000031'),
  'We miss you at GEN Barber!',
  'a new text leaves reminders already sent as they were'
);

-- Turned off: nobody is due anymore.
update public.programs set reminder_days = null
where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.member('20000000-0000-0000-0000-000000000041', '10000000-0000-0000-0000-000000000001', 90);

select is_empty(
  $$ select * from public.claim_due_reminders(40) $$,
  'a program with reminders turned off reminds nobody'
);

select * from finish();
rollback;
