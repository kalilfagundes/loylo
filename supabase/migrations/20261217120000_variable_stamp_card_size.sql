-- Stamp cards of any size between 3 and 20, instead of always 10. The size is
-- chosen when the program is created, like its kind: members' cards only make
-- sense in one size. Existing programs keep cards of 10.

-- Programs ------------------------------------------------------------------------

alter table public.programs
  add column stamp_card_size smallint not null default 10
    check (stamp_card_size between 3 and 20),
  drop constraint programs_initial_stamps_check,
  -- A new card is never full.
  add constraint programs_initial_stamps_check
    check (initial_stamps >= 0 and initial_stamps < stamp_card_size);

comment on column public.programs.stamp_card_size is 'Stamps that fill a card and give the reward. Set on insert only.';
comment on column public.programs.stamp_images_path is 'Folder of the stamp card images (0 to `stamp_card_size` stamps), generated in the browser. A new folder for every new design.';

-- Set on insert only, like `kind`: no column grant to update it.
grant insert (stamp_card_size) on table public.programs to authenticated;

-- Members and their ledger ---------------------------------------------------------
-- These checks cannot read the program: they bound every card, and the trigger
-- and `add_stamps` below check the program's own size.

alter table public.members
  drop constraint members_stamps_check,
  add constraint members_stamps_check check (stamps between 0 and 20);

comment on column public.members.stamps is 'Stamps on the member''s current card, out of the program''s `stamp_card_size`.';

alter table public.stamp_transactions
  drop constraint stamp_transactions_delta_check,
  add constraint stamp_transactions_delta_check
    check (delta between -20 and 20 and delta <> 0),
  drop constraint stamp_transactions_balance_after_check,
  add constraint stamp_transactions_balance_after_check
    check (balance_after between 0 and 20);

-- Cards hold at most the program's size, and a reward is given for a card
-- full at that size. Team members can update `members.stamps` directly, so
-- this trigger, not only `add_stamps`, enforces the size.
create or replace function private.record_stamp_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_stamps smallint := 0;
  card_size smallint;
begin
  select programs.stamp_card_size into card_size
  from public.programs
  where programs.id = new.program_id;
  if new.stamps > card_size then
    raise exception 'A card holds at most % stamps', card_size
      using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' then
    previous_stamps := old.stamps;
    if new.stamp_rewards <> old.stamp_rewards then
      if new.stamp_rewards <> old.stamp_rewards + 1 or old.stamps <> card_size then
        raise exception 'A reward is given for a full card, one at a time'
          using errcode = 'LY005';
      end if;
      insert into public.stamp_transactions (member_id, kind, delta, balance_after, created_by)
      values (new.id, 'reward', -old.stamps, 0, auth.uid());
      previous_stamps := 0;
    end if;
  end if;

  if new.stamps <> previous_stamps then
    insert into public.stamp_transactions (member_id, kind, delta, balance_after, created_by)
    values (
      new.id,
      case
        when tg_op = 'INSERT' then 'welcome'
        when new.stamps > previous_stamps then 'stamp'
        else 'adjustment'
      end::public.stamp_transaction_kind,
      new.stamps - previous_stamps,
      new.stamps,
      auth.uid()
    );
  end if;
  return null;
end;
$$;

-- Changing stamps ----------------------------------------------------------------------

-- Same contract as before, with the program's card size: `count` is at most
-- one card, either way.
create or replace function public.add_stamps(member_id uuid, count integer)
returns table (stamps smallint, reward_given boolean)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  card_size smallint;
  current_stamps smallint;
  current_kind public.program_kind;
begin
  -- No card is larger than 20: checked before looking the member up.
  if add_stamps.count = 0 or abs(add_stamps.count) > 20 then
    raise exception 'count must be between -20 and 20, and not zero'
      using errcode = 'invalid_parameter_value';
  end if;

  -- Concurrent changes to the member wait here, then see this one.
  select members.stamps, programs.kind, programs.stamp_card_size
  into current_stamps, current_kind, card_size
  from public.members
  join public.programs on programs.id = members.program_id
  where members.id = add_stamps.member_id
  for update of members;

  if not found then
    return;
  end if;
  if current_kind <> 'stamps' then
    raise exception 'This program does not use stamps' using errcode = 'LY003';
  end if;
  if abs(add_stamps.count) > card_size then
    raise exception 'count must be between -% and %', card_size, card_size
      using errcode = 'invalid_parameter_value';
  end if;

  if add_stamps.count > 0 and current_stamps = card_size then
    return query
      update public.members
      set stamps = add_stamps.count, stamp_rewards = members.stamp_rewards + 1
      where members.id = add_stamps.member_id
      returning members.stamps, true;
    return;
  end if;

  if current_stamps + add_stamps.count > card_size then
    raise exception 'Only % stamps fit on the card', card_size - current_stamps
      using errcode = 'LY004';
  end if;

  return query
    update public.members
    set stamps = members.stamps + add_stamps.count
    where members.id = add_stamps.member_id
    returning members.stamps, false;
end;
$$;
