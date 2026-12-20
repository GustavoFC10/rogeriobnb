create table if not exists public.people (
  id text primary key check (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null,
  initials text not null,
  created_at timestamptz not null default now()
);

insert into public.people (id, name, initials) values
  ('celine', 'Celine', 'C'),
  ('gustavo', 'Gustavo', 'G'),
  ('kaua-norris', 'Kaua Norris', 'KN'),
  ('leo-valerio', 'Leo Valerio', 'LV'),
  ('lucas', 'Lucas', 'L'),
  ('mateus-carioca', 'Mateus Carioca', 'MC'),
  ('paula', 'Paula', 'P'),
  ('pato', 'Pato', 'P'),
  ('nathan', 'Nathan', 'N'),
  ('luis-henrique', 'Luis Henrique', 'LH'),
  ('sekne', 'Sekne', 'S'),
  ('nathalia', 'Nathalia', 'N'),
  ('dan-elegante', 'Dan Elegante', 'DE'),
  ('correia', 'Correia', 'C'),
  ('jose-lemos', 'José Lemos', 'JL')
on conflict (id) do update set name = excluded.name, initials = excluded.initials;

create table if not exists public.group_memberships (
  group_id text not null check (group_id in ('rogeriozona', 'familia', 'amigos-do-joao', 'mateus')),
  person_id text not null references public.people(id) on delete cascade,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (group_id, person_id)
);

insert into public.group_memberships (group_id, person_id, sort_order) values
  ('rogeriozona', 'celine', 1),
  ('rogeriozona', 'gustavo', 2),
  ('rogeriozona', 'kaua-norris', 3),
  ('rogeriozona', 'leo-valerio', 4),
  ('rogeriozona', 'lucas', 5),
  ('rogeriozona', 'mateus-carioca', 6),
  ('rogeriozona', 'paula', 7),
  ('rogeriozona', 'pato', 8),
  ('rogeriozona', 'nathan', 9),
  ('rogeriozona', 'luis-henrique', 10),
  ('rogeriozona', 'sekne', 11),
  ('rogeriozona', 'nathalia', 12),
  ('rogeriozona', 'dan-elegante', 13),
  ('rogeriozona', 'correia', 14),
  ('mateus', 'pato', 1),
  ('mateus', 'gustavo', 2),
  ('mateus', 'mateus-carioca', 3),
  ('mateus', 'luis-henrique', 4),
  ('mateus', 'jose-lemos', 5)
on conflict (group_id, person_id) do update set sort_order = excluded.sort_order;

create table if not exists public.listing_interactions (
  group_id text not null check (group_id in ('rogeriozona', 'familia', 'amigos-do-joao', 'mateus')),
  person_id text not null default '',
  listing_id text not null check (listing_id ~ '^[0-9]{1,25}$'),
  liked boolean not null default false,
  favorite boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (group_id, person_id, listing_id)
);

alter table public.people enable row level security;
alter table public.group_memberships enable row level security;
alter table public.listing_interactions enable row level security;

comment on table public.people is 'Identidades globais reutilizadas como membros de um ou mais grupos.';
comment on table public.group_memberships is 'Associa pessoas globais aos grupos e define a ordem de seleção.';
comment on table public.listing_interactions is 'Likes e favoritos por grupo, pessoa e imóvel; acesso somente pela API de servidor.';
