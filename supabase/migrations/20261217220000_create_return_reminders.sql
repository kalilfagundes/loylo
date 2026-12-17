-- Return reminders: a program can remind members who have not visited for a
-- number of days. One reminder per absence: the next visit clears it.

-- Program settings ------------------------------------------------------------

alter table public.programs
  add column reminder_days smallint check (reminder_days between 7 and 365),
  add column reminder_message text check (
    char_length(reminder_message) between 1 and 100
    and reminder_message ~ '[^[:space:]]'
  ),
  add constraint programs_reminder_message_required check (
    reminder_days is null or reminder_message is not null
  );

comment on column public.programs.reminder_days is 'Days without a visit after which a member gets a return reminder; null turns reminders off.';
comment on column public.programs.reminder_message is 'Text of the return reminder. Kept when reminders are turned off.';

-- Admins change them: the update policy of programs limits rows to admins.
grant update (reminder_days, reminder_message) on table public.programs to authenticated;

-- Member visits and reminders ---------------------------------------------------

alter table public.members
  add column last_visit_at timestamptz not null default now(),
  add column reminder text check (char_length(reminder) between 1 and 100);

comment on column public.members.last_visit_at is 'Last time the member got points, stamps or a reward; enrollment until then.';
comment on column public.members.reminder is 'Return reminder sent since the last visit, shown on the member''s passes; null when not reminded.';

-- Existing members: their last visit, as `program_visits` counts visits. Their
-- passes do not change, so `updated_at` (their version for Apple) stays.
alter table public.members disable trigger members_set_updated_at;

update public.members
set last_visit_at = greatest(
  members.created_at,
  (
    select max(point_transactions.created_at)
    from public.point_transactions
    where point_transactions.member_id = members.id
      and point_transactions.kind = 'adjustment'
      and point_transactions.delta > 0
  ),
  (
    select max(stamp_transactions.created_at)
    from public.stamp_transactions
    where stamp_transactions.member_id = members.id
      and stamp_transactions.kind in ('stamp', 'reward')
  )
);

alter table public.members enable trigger members_set_updated_at;

-- A visit (more points, more stamps or a reward) clears the reminder: the next
-- absence gets its own.
create function private.record_member_visit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.last_visit_at := now();
  new.reminder := null;
  return new;
end;
$$;

create trigger members_record_visit
  before update of points, stamps, stamp_rewards on public.members
  for each row when (
    new.points > old.points
    or new.stamps > old.stamps
    or new.stamp_rewards > old.stamp_rewards
  )
  execute function private.record_member_visit();

-- Members waiting for a reminder, by program.
create index members_due_for_reminder_idx on public.members (program_id, last_visit_at)
  where reminder is null;

-- The Apple reminder field ----------------------------------------------------------

-- Wallet only notifies a change to a field the pass already has: an Apple pass
-- needs its reminder field before the reminder. Passes downloaded before this
-- release lack it until their devices download them again.
alter table public.wallet_passes
  add column reminder_field boolean not null default false,
  add column reminder_field_requested_at timestamptz;

comment on column public.wallet_passes.reminder_field is 'Apple: Wallet downloaded the pass with its reminder field, so a reminder notifies.';
comment on column public.wallet_passes.reminder_field_requested_at is 'Apple: when the scheduled job asked the pass''s devices to download it, to get the reminder field before the reminder.';

-- The request is a new version of the pass, or devices that already have the
-- latest one would not download it again. Same as before, plus that request.
create or replace function public.list_apple_device_passes(
  device_library_identifier text,
  updated_since timestamptz default null
)
returns table (serial_number text, last_updated timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select passes.serial_number, max(versions.updated_at) over () as last_updated
  from public.apple_devices as devices
  join public.apple_registrations as registrations on registrations.device_id = devices.id
  join public.wallet_passes as passes on passes.id = registrations.pass_id
  join public.members on members.id = passes.member_id
  join public.programs on programs.id = members.program_id
  cross join lateral (
    -- `greatest` skips nulls: passes never asked for the field.
    select greatest(
      passes.created_at, members.updated_at, programs.updated_at,
      passes.reminder_field_requested_at
    ) as updated_at
  ) as versions
  where devices.device_library_identifier = list_apple_device_passes.device_library_identifier
    and (
      list_apple_device_passes.updated_since is null
      or versions.updated_at > list_apple_device_passes.updated_since
    );
$$;

-- Sending reminders -----------------------------------------------------------------

-- Claims members due for a reminder: members whose program has reminders on,
-- who have not visited for its number of days, hold an installed pass and
-- were not reminded since. Returns them with their installed passes, for the
-- server to notify. Marked first, so a failed send is not retried rather than
-- sent twice. Concurrent calls skip each other's members.
--
-- A member with an Apple pass that lacks the reminder field is not reminded
-- yet: the row has `prepare` set, with those passes, for the server to ask
-- their devices to download them. The member is reminded once they did, or a
-- day later.
--
-- Every wallet request counts toward the Worker's subrequest limit: members
-- are taken while their requests (one per Apple device, one per Google pass)
-- fit in `max_requests`, and always at least one. Programs take turns, each
-- starting with its members away the longest, so a program turning reminders
-- on for many members does not hold up the others.
--
-- Server only: the scheduled job calls it with the admin client.
create function public.claim_due_reminders(max_requests integer)
returns table (
  member_id uuid,
  prepare boolean,
  program_name text,
  reminder text,
  apple_pass_ids uuid[],
  google_pass_ids uuid[]
)
language sql
volatile
security invoker
set search_path = ''
as $$
  with due as (
    select
      members.id,
      members.last_visit_at,
      row_number() over (
        partition by members.program_id
        order by members.last_visit_at, members.id
      ) as turn
    from public.programs
    join public.members on members.program_id = programs.id
    where programs.reminder_days is not null
      and members.reminder is null
      and members.last_visit_at < now() - make_interval(days => programs.reminder_days)
      and exists (
        select 1 from public.wallet_passes
        where wallet_passes.member_id = members.id
          and wallet_passes.installed_at is not null
          and wallet_passes.uninstalled_at is null
      )
      -- Adding the card again (a new phone, enrolling again) happens at the
      -- counter: it restarts the absence like a visit.
      and not exists (
        select 1 from public.wallet_passes
        where wallet_passes.member_id = members.id
          and wallet_passes.installed_at >= now() - make_interval(days => programs.reminder_days)
      )
      -- Devices asked for the reminder field get a day to download the pass.
      and not exists (
        select 1 from public.wallet_passes
        where wallet_passes.member_id = members.id
          and wallet_passes.installed_at is not null
          and wallet_passes.uninstalled_at is null
          and not wallet_passes.reminder_field
          and wallet_passes.reminder_field_requested_at > now() - interval '1 day'
      )
  ),
  -- Each member costs at least one request: no more members than requests.
  locked as (
    select members.id, due.turn, due.last_visit_at
    from public.members
    join due on due.id = members.id
    -- Checked again on the locked row: a concurrent claim or visit may have
    -- changed it.
    where members.reminder is null
      and members.last_visit_at = due.last_visit_at
    order by due.turn, due.last_visit_at, members.id
    limit greatest(claim_due_reminders.max_requests, 0)
    for update of members skip locked
  ),
  passes as (
    select
      wallet_passes.id,
      wallet_passes.member_id,
      wallet_passes.provider,
      coalesce(
        wallet_passes.provider = 'apple'
        and not wallet_passes.reminder_field
        and wallet_passes.reminder_field_requested_at is null,
        false
      ) as lacks_field,
      case wallet_passes.provider
        when 'apple' then (
          select count(*) from public.apple_registrations
          where apple_registrations.pass_id = wallet_passes.id
        )
        else 1
      end as requests
    from public.wallet_passes
    join locked on locked.id = wallet_passes.member_id
    where wallet_passes.installed_at is not null
      and wallet_passes.uninstalled_at is null
  ),
  -- Preparing a member pushes only the passes that lack the field.
  costs as (
    select
      passes.member_id as id,
      bool_or(passes.lacks_field) as prepare,
      case
        when bool_or(passes.lacks_field)
          then sum(passes.requests) filter (where passes.lacks_field)
        else sum(passes.requests)
      end as requests
    from passes
    group by passes.member_id
  ),
  taken as (
    select queue.id, queue.prepare
    from (
      select
        costs.id,
        costs.prepare,
        row_number() over turns as position,
        sum(costs.requests) over turns as requests
      from costs
      join locked on locked.id = costs.id
      window turns as (order by locked.turn, locked.last_visit_at, locked.id)
    ) as queue
    where queue.requests <= claim_due_reminders.max_requests or queue.position = 1
  ),
  requested as (
    update public.wallet_passes
    set reminder_field_requested_at = now()
    from passes, taken
    where wallet_passes.id = passes.id
      and passes.lacks_field
      and taken.id = passes.member_id
      and taken.prepare
      -- Checked again on the locked row: a concurrent claim may have asked.
      and wallet_passes.reminder_field_requested_at is null
    returning wallet_passes.id, wallet_passes.member_id
  ),
  -- Also bumps `members.updated_at`, which marks their passes as updated.
  reminded as (
    update public.members
    set reminder = programs.reminder_message
    from taken, public.programs
    where members.id = taken.id
      and not taken.prepare
      and programs.id = members.program_id
    returning members.id, members.reminder, programs.name
  )
  select
    reminded.id,
    false,
    reminded.name,
    reminded.reminder,
    coalesce(array_agg(passes.id order by passes.id) filter (where passes.provider = 'apple'), '{}'),
    coalesce(array_agg(passes.id order by passes.id) filter (where passes.provider = 'google'), '{}')
  from reminded
  join passes on passes.member_id = reminded.id
  group by reminded.id, reminded.name, reminded.reminder
  union all
  select
    requested.member_id,
    true,
    null,
    null,
    array_agg(requested.id order by requested.id),
    '{}'
  from requested
  group by requested.member_id;
$$;

revoke execute on function public.claim_due_reminders from public, anon, authenticated;
grant execute on function public.claim_due_reminders to service_role;
