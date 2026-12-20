alter table public.listing_interactions add column if not exists person_id text not null default '';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'listing_interactions' and column_name = 'profile_id'
  ) then
    execute 'update public.listing_interactions set person_id = profile_id where person_id = $1 and profile_id <> $1' using '';
  end if;
end $$;

alter table public.listing_interactions drop constraint if exists listing_interactions_pkey;
alter table public.listing_interactions drop column if exists profile_id;
alter table public.listing_interactions add constraint listing_interactions_pkey primary key (group_id, person_id, listing_id);

comment on column public.listing_interactions.person_id is
  'Identidade global; a mesma pessoa mantém o mesmo ID quando participa de vários grupos.';
