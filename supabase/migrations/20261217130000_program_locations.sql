-- The stores of a program. Wallets show its passes near them: Apple suggests
-- the pass on the lock screen with the store's message, Android notifies.
-- Both take at most 10 locations. Stored on the program, so saving them bumps
-- `programs.updated_at`, which marks every pass as updated.

create function private.program_locations_are_valid(locations jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(locations) = 'array'
    and jsonb_array_length(locations) <= 10
    and not exists (
      select
      from jsonb_array_elements(locations) as stores (store)
      -- `case` keeps `jsonb_object_keys` away from anything but an object.
      where (
        case
          when jsonb_typeof(store) <> 'object' then false
          else (select count(*) from jsonb_object_keys(store)) = 4
            and jsonb_typeof(store -> 'name') = 'string'
            and char_length(btrim(store ->> 'name')) between 1 and 40
            and jsonb_typeof(store -> 'message') = 'string'
            and char_length(btrim(store ->> 'message')) between 1 and 60
            and jsonb_typeof(store -> 'latitude') = 'number'
            and (store ->> 'latitude')::numeric between -90 and 90
            and jsonb_typeof(store -> 'longitude') = 'number'
            and (store ->> 'longitude')::numeric between -180 and 180
        end
      ) is not true
    );
$$;

comment on function private.program_locations_are_valid is 'Whether `locations` is a list of at most 10 stores, each with a name, coordinates and a message.';

alter table public.programs
  add column locations jsonb not null default '[]'
    constraint programs_locations_check
    check (private.program_locations_are_valid(locations));

comment on column public.programs.locations is 'Stores where wallets show the passes: [{name, latitude, longitude, message}], at most 10.';

grant update (locations) on table public.programs to authenticated;
