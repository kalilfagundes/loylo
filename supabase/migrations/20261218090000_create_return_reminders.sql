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

-- Sending reminders -----------------------------------------------------------------

-- Marks members due for a reminder and returns them with their installed
-- passes, for the server to notify: members whose program has reminders on,
-- who have not visited for its number of days, hold an installed pass and
-- were not reminded since. Marked first, so a failed send is not retried
-- rather than sent twice. Concurrent calls skip each other's members.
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
  with installed_passes as (
    select wallet_passes.id, wallet_passes.member_id, wallet_passes.provider
    from public.wallet_passes
    where wallet_passes.installed_at is not null
      and wallet_passes.uninstalled_at is null
  ),
  due as (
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
        select 1 from installed_passes
        where installed_passes.member_id = members.id
      )
  ),
  -- Each member costs at least one request: no more members than requests.
  locked as (
    select members.id, due.turn, due.last_visit_at
    from public.members
    join due on due.id = members.id
    -- Checked again on the locked row: a concurrent call may have reminded it.
    where members.reminder is null
    order by due.turn, due.last_visit_at, members.id
    limit greatest(claim_due_reminders.max_requests, 0)
    for update of members skip locked
  ),
  costed as (
    select
      locked.id,
      row_number() over queue as position,
      sum(
        (
          select count(*)
          from installed_passes
          join public.apple_registrations
            on apple_registrations.pass_id = installed_passes.id
          where installed_passes.member_id = locked.id
            and installed_passes.provider = 'apple'
        ) + (
          select count(*)
          from installed_passes
          where installed_passes.member_id = locked.id
            and installed_passes.provider = 'google'
        )
      ) over queue as requests
    from locked
    window queue as (order by locked.turn, locked.last_visit_at, locked.id)
  ),
  -- Also bumps `members.updated_at`, which marks their passes as updated.
  reminded as (
    update public.members
    set reminder = programs.reminder_message
    from costed, public.programs
    where members.id = costed.id
      and (costed.requests <= claim_due_reminders.max_requests or costed.position = 1)
      and programs.id = members.program_id
    returning members.id, members.reminder, programs.name
  )
  select
    reminded.id,
    reminded.name,
    reminded.reminder,
    coalesce(array_agg(installed_passes.id order by installed_passes.id) filter (where installed_passes.provider = 'apple'), '{}'),
    coalesce(array_agg(installed_passes.id order by installed_passes.id) filter (where installed_passes.provider = 'google'), '{}')
  from reminded
  join installed_passes on installed_passes.member_id = reminded.id
  group by reminded.id, reminded.name, reminded.reminder;
$$;

revoke execute on function public.claim_due_reminders from public, anon, authenticated;
grant execute on function public.claim_due_reminders to service_role;
