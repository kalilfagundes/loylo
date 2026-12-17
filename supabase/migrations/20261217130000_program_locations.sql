-- The stores of a program. Wallets show its passes near them: Apple suggests
-- the pass on the lock screen with the store's message, Android notifies.
-- Both take at most 10 locations. Stored on the program, so saving them bumps
-- `programs.updated_at`, which marks every pass as updated.

create function private.program_locations_are_valid(locations jsonb)
returns boolean
language sql
immutable
set search_path = ''
-- The regex below is written with backslash escapes.
set standard_conforming_strings = on
as $$
  select jsonb_typeof(locations) = 'array'
    and jsonb_array_length(locations) <= 10
    and not exists (
      select
      from jsonb_array_elements(locations) as stores (store)
      -- Text of 1 or more characters with no whitespace at either end, by the
      -- rule of JavaScript's `trim()`: the app trims before saving and reads
      -- with that rule, so this accepts nothing the app cannot read.
      cross join (
        select '^[^\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]'
          || '(.*[^\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff])?$'
      ) as rules (trimmed)
      -- `case` keeps `jsonb_object_keys` away from anything but an object.
      where (
        case
          when jsonb_typeof(store) <> 'object' then false
          else (select count(*) from jsonb_object_keys(store)) = 4
            and jsonb_typeof(store -> 'name') = 'string'
            and store ->> 'name' ~ rules.trimmed
            and char_length(store ->> 'name') <= 40
            and jsonb_typeof(store -> 'message') = 'string'
            and store ->> 'message' ~ rules.trimmed
            and char_length(store ->> 'message') <= 60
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
