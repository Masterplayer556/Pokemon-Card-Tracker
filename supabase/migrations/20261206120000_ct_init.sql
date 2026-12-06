-- =====================================================================
-- Card Tracker – Datenbank, Version 1
--
-- Ausführen: Supabase Dashboard → SQL Editor → "New query" → alles
-- einfügen → "Run". Das Skript ist idempotent (darf mehrfach laufen).
--
-- Nutzt nur Standard-Postgres, Supabase Auth und Supabase Storage.
-- Läuft deshalb auch auf einem selbst gehosteten Supabase (Raspberry Pi).
--
-- Alle Objekte haben das Präfix ct_ (Card Tracker).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Hilfsfunktionen
-- ---------------------------------------------------------------------

-- Setzt updated_at bei jedem UPDATE automatisch.
create or replace function public.ct_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- Markt einer Kartensprache. DE und EN teilen sich bei Cardmarket und
-- TCGplayer dieselben Produkte (Preise gelten sprachübergreifend).
-- JP und CN sind eigene Drucke mit eigenen Sets.
create or replace function public.ct_market(lang text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when lang in ('de', 'en') then 'intl' else lang end
$$;


-- ---------------------------------------------------------------------
-- 2. Katalog und Preise (global, für alle angemeldeten Nutzer lesbar)
-- ---------------------------------------------------------------------

-- Sets mit Kartenliste (für Fortschritt und fehlende Karten).
create table if not exists public.ct_sets (
  set_id       text not null,
  lang         text not null check (lang in ('de', 'en', 'ja', 'zh-tw', 'zh-cn')),
  name         text not null,
  serie_id     text,
  serie_name   text,
  release_date date,
  logo         text,
  symbol       text,
  official     int,
  total        int,
  cards        jsonb not null default '[]'::jsonb,  -- [{id, localId, name, image}]
  updated_at   timestamptz not null default now(),
  primary key (set_id, lang)
);

-- Karten, die jemand besitzt (Name, Bild, Varianten in der jeweiligen Sprache).
create table if not exists public.ct_cards (
  card_id     text not null,
  lang        text not null check (lang in ('de', 'en', 'ja', 'zh-tw', 'zh-cn')),
  set_id      text not null,
  local_id    text not null,
  name        text not null,
  rarity      text,
  image       text,      -- TCGdex-Basis-URL ohne /high.webp
  image_lang  text,      -- Sprache des Bildes (Fallback EN, wenn DE fehlt)
  variants    jsonb not null default '[]'::jsonb,  -- [{key, label}]
  updated_at  timestamptz not null default now(),
  primary key (card_id, lang)
);
create index if not exists ct_cards_set_idx on public.ct_cards (set_id, lang);

-- Aktuelle Rohpreise pro Karte und Variante (variant '' = Karte allgemein).
-- Cardmarket in EUR, TCGplayer in USD.
create table if not exists public.ct_prices (
  card_id     text not null,
  market      text not null check (market in ('intl', 'ja', 'zh-tw', 'zh-cn')),
  variant     text not null default '',
  set_id      text not null,
  specific    boolean not null default false,  -- true = eigener Preis für genau diese Variante
  cm_trend    numeric(12, 2),
  cm_avg      numeric(12, 2),
  cm_low      numeric(12, 2),
  cm_avg1     numeric(12, 2),
  cm_avg7     numeric(12, 2),
  cm_avg30    numeric(12, 2),
  tcp_market  numeric(12, 2),
  tcp_low     numeric(12, 2),
  tcp_mid     numeric(12, 2),
  tcp_high    numeric(12, 2),
  cm_updated  timestamptz,
  tcp_updated timestamptz,
  fetched_at  timestamptz not null default now(),
  primary key (card_id, market, variant)
);
create index if not exists ct_prices_set_idx on public.ct_prices (set_id, market);

-- Preisverlauf: ein Eintrag pro Tag (nur für Karten, die jemand besitzt).
create table if not exists public.ct_price_history (
  card_id    text not null,
  market     text not null,
  variant    text not null default '',
  day        date not null,
  cm_trend   numeric(12, 2),
  cm_avg1    numeric(12, 2),
  cm_avg7    numeric(12, 2),
  cm_avg30   numeric(12, 2),
  cm_low     numeric(12, 2),
  tcp_market numeric(12, 2),
  primary key (card_id, market, variant, day)
);

-- Wechselkurse pro Tag (Basis EUR, Quelle Frankfurter/EZB).
create table if not exists public.ct_fx_rates (
  day        date primary key,
  chf        numeric(12, 6) not null,  -- 1 EUR = x CHF
  usd        numeric(12, 6) not null,  -- 1 EUR = x USD
  fetched_at timestamptz not null default now()
);

-- PSA-Preise (vorbereitet für nach dem Pi-Umzug, in Version 1 leer).
-- market 'intl' = englische Karte (gilt "≈ EN" auch für DE), 'ja' = japanisch.
create table if not exists public.ct_psa_prices (
  card_id    text not null,
  market     text not null check (market in ('intl', 'ja')),
  day        date not null,
  raw        numeric(12, 2),   -- ungegradeter Verkaufspreis laut Quelle
  psa8       numeric(12, 2),
  psa9       numeric(12, 2),
  psa10      numeric(12, 2),
  currency   text not null default 'USD' check (currency in ('CHF', 'EUR', 'USD')),
  source     text not null default 'pokemonpricetracker',
  fetched_at timestamptz not null default now(),
  primary key (card_id, market, day)
);

-- Protokoll des täglichen Jobs (App zeigt "Preise aktualisiert am …").
create table if not exists public.ct_job_runs (
  id          bigint generated always as identity primary key,
  job         text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  status      text not null default 'running' check (status in ('running', 'ok', 'warning', 'error')),
  stats       jsonb not null default '{}'::jsonb,
  error       text
);
create index if not exists ct_job_runs_job_idx on public.ct_job_runs (job, started_at desc);


-- ---------------------------------------------------------------------
-- 3. Persönliche Daten (RLS: jeder sieht nur seine eigenen Zeilen)
-- ---------------------------------------------------------------------

create table if not exists public.ct_settings (
  user_id           uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  currency          text not null default 'CHF' check (currency in ('CHF', 'EUR', 'USD')),
  condition_factors jsonb not null default '{"MT":1,"NM":1,"EX":0.85,"GD":0.7,"LP":0.6,"PL":0.45,"PO":0.3}'::jsonb,
  lang_factors      jsonb not null default '{"de":1,"en":1,"ja":1,"zh-tw":1,"zh-cn":1}'::jsonb,
  updated_at        timestamptz not null default now()
);

-- Ein Eintrag pro physischem Exemplar.
create table if not exists public.ct_items (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id           text not null,
  lang              text not null check (lang in ('de', 'en', 'ja', 'zh-tw', 'zh-cn')),
  set_id            text not null,
  variant           text not null default '',
  condition         text not null default 'NM' check (condition in ('MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO')),
  purchase_price    numeric(12, 2) check (purchase_price >= 0),
  purchase_currency text not null default 'CHF' check (purchase_currency in ('CHF', 'EUR', 'USD')),
  purchase_date     date,
  purchase_fx_chf   numeric(12, 6),  -- Kurs am Kauf- bzw. Erfassungstag (1 EUR = x CHF)
  purchase_fx_usd   numeric(12, 6),
  sale_price        numeric(12, 2) check (sale_price >= 0),
  sale_currency     text check (sale_currency in ('CHF', 'EUR', 'USD')),
  sale_date         date,            -- gesetzt = verkauft
  sale_fx_chf       numeric(12, 6),
  sale_fx_usd       numeric(12, 6),
  note              text,
  photo_path        text,            -- Pfad im Bucket ct-photos: {user_id}/{item_id}.webp
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists ct_items_user_idx on public.ct_items (user_id);
create index if not exists ct_items_card_idx on public.ct_items (card_id, lang);
create index if not exists ct_items_set_idx on public.ct_items (set_id, lang);

-- Manueller Preis (z. B. für JP/CN-Karten ohne API-Preis). variant '' = alle Varianten.
create table if not exists public.ct_manual_prices (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id    text not null,
  lang       text not null check (lang in ('de', 'en', 'ja', 'zh-tw', 'zh-cn')),
  variant    text not null default '',
  price      numeric(12, 2) not null check (price >= 0),
  currency   text not null default 'CHF' check (currency in ('CHF', 'EUR', 'USD')),
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id, lang, variant)
);

-- Gesamtwert pro Tag (schreibt nur der tägliche Job).
create table if not exists public.ct_value_snapshots (
  user_id      uuid not null references auth.users (id) on delete cascade,
  day          date not null,
  value_eur    numeric(14, 2) not null,
  value_chf    numeric(14, 2) not null,
  value_usd    numeric(14, 2) not null,
  invested_eur numeric(14, 2) not null,
  invested_chf numeric(14, 2) not null,
  invested_usd numeric(14, 2) not null,
  items        int not null,
  priced       int not null,
  created_at   timestamptz not null default now(),
  primary key (user_id, day)
);


-- ---------------------------------------------------------------------
-- 4. Trigger für updated_at
-- ---------------------------------------------------------------------

drop trigger if exists ct_sets_touch on public.ct_sets;
create trigger ct_sets_touch before update on public.ct_sets
  for each row execute function public.ct_touch_updated_at();

drop trigger if exists ct_cards_touch on public.ct_cards;
create trigger ct_cards_touch before update on public.ct_cards
  for each row execute function public.ct_touch_updated_at();

drop trigger if exists ct_settings_touch on public.ct_settings;
create trigger ct_settings_touch before update on public.ct_settings
  for each row execute function public.ct_touch_updated_at();

drop trigger if exists ct_items_touch on public.ct_items;
create trigger ct_items_touch before update on public.ct_items
  for each row execute function public.ct_touch_updated_at();

drop trigger if exists ct_manual_prices_touch on public.ct_manual_prices;
create trigger ct_manual_prices_touch before update on public.ct_manual_prices
  for each row execute function public.ct_touch_updated_at();


-- ---------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------

alter table public.ct_sets            enable row level security;
alter table public.ct_cards           enable row level security;
alter table public.ct_prices          enable row level security;
alter table public.ct_price_history   enable row level security;
alter table public.ct_fx_rates        enable row level security;
alter table public.ct_psa_prices      enable row level security;
alter table public.ct_job_runs        enable row level security;
alter table public.ct_settings        enable row level security;
alter table public.ct_items           enable row level security;
alter table public.ct_manual_prices   enable row level security;
alter table public.ct_value_snapshots enable row level security;

-- Katalog-Caches: lesen; die App ergänzt Karten, Sets und aktuelle Preise
-- beim Erfassen, damit der Wert sofort sichtbar ist (nicht erst nach dem Job).
drop policy if exists ct_sets_read on public.ct_sets;
create policy ct_sets_read on public.ct_sets for select to authenticated using (true);
drop policy if exists ct_sets_insert on public.ct_sets;
create policy ct_sets_insert on public.ct_sets for insert to authenticated with check (true);
drop policy if exists ct_sets_update on public.ct_sets;
create policy ct_sets_update on public.ct_sets for update to authenticated using (true) with check (true);

drop policy if exists ct_cards_read on public.ct_cards;
create policy ct_cards_read on public.ct_cards for select to authenticated using (true);
drop policy if exists ct_cards_insert on public.ct_cards;
create policy ct_cards_insert on public.ct_cards for insert to authenticated with check (true);
drop policy if exists ct_cards_update on public.ct_cards;
create policy ct_cards_update on public.ct_cards for update to authenticated using (true) with check (true);

drop policy if exists ct_prices_read on public.ct_prices;
create policy ct_prices_read on public.ct_prices for select to authenticated using (true);
drop policy if exists ct_prices_insert on public.ct_prices;
create policy ct_prices_insert on public.ct_prices for insert to authenticated with check (true);
drop policy if exists ct_prices_update on public.ct_prices;
create policy ct_prices_update on public.ct_prices for update to authenticated using (true) with check (true);

-- Nur lesen (schreibt der tägliche Job mit dem service_role-Key).
drop policy if exists ct_price_history_read on public.ct_price_history;
create policy ct_price_history_read on public.ct_price_history for select to authenticated using (true);

drop policy if exists ct_fx_rates_read on public.ct_fx_rates;
create policy ct_fx_rates_read on public.ct_fx_rates for select to authenticated using (true);

drop policy if exists ct_psa_prices_read on public.ct_psa_prices;
create policy ct_psa_prices_read on public.ct_psa_prices for select to authenticated using (true);

drop policy if exists ct_job_runs_read on public.ct_job_runs;
create policy ct_job_runs_read on public.ct_job_runs for select to authenticated using (true);

-- Persönliche Tabellen: nur eigene Zeilen.
drop policy if exists ct_settings_own on public.ct_settings;
create policy ct_settings_own on public.ct_settings for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists ct_items_own on public.ct_items;
create policy ct_items_own on public.ct_items for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists ct_manual_prices_own on public.ct_manual_prices;
create policy ct_manual_prices_own on public.ct_manual_prices for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists ct_value_snapshots_read_own on public.ct_value_snapshots;
create policy ct_value_snapshots_read_own on public.ct_value_snapshots for select to authenticated
  using ((select auth.uid()) = user_id);


-- ---------------------------------------------------------------------
-- 6. Views für die App (security_invoker: RLS der Basistabellen gilt)
-- ---------------------------------------------------------------------

-- Meine Karten (Name, Bild, Varianten).
create or replace view public.ct_my_cards
with (security_invoker = on) as
select c.*
from public.ct_cards c
where exists (
  select 1 from public.ct_items i
  where i.card_id = c.card_id and i.lang = c.lang
);

-- Sets, in denen ich Karten habe (bei DE/EN beide Sprachfassungen).
create or replace view public.ct_my_sets
with (security_invoker = on) as
select s.*
from public.ct_sets s
where exists (
  select 1 from public.ct_items i
  where i.set_id = s.set_id and public.ct_market(i.lang) = public.ct_market(s.lang)
);

-- Aktuelle Preise meiner Karten, dazu der Preis vor 7 und 30 Tagen (für den Trend).
create or replace view public.ct_my_prices
with (security_invoker = on) as
select
  p.*,
  h7.day         as day_7d,
  h7.cm_trend    as cm_trend_7d,
  h7.tcp_market  as tcp_market_7d,
  h30.day        as day_30d,
  h30.cm_trend   as cm_trend_30d,
  h30.tcp_market as tcp_market_30d
from public.ct_prices p
left join lateral (
  select h.day, h.cm_trend, h.tcp_market
  from public.ct_price_history h
  where h.card_id = p.card_id and h.market = p.market and h.variant = p.variant
    and h.day <= current_date - 7
  order by h.day desc
  limit 1
) h7 on true
left join lateral (
  select h.day, h.cm_trend, h.tcp_market
  from public.ct_price_history h
  where h.card_id = p.card_id and h.market = p.market and h.variant = p.variant
    and h.day <= current_date - 30
  order by h.day desc
  limit 1
) h30 on true
where exists (
  select 1 from public.ct_items i
  where i.card_id = p.card_id and public.ct_market(i.lang) = p.market
);

-- Preise aller Karten in meinen Sets (für "Kosten bis zum kompletten Set").
create or replace view public.ct_my_set_prices
with (security_invoker = on) as
select p.card_id, p.market, p.variant, p.set_id, p.specific, p.cm_trend, p.tcp_market
from public.ct_prices p
where exists (
  select 1 from public.ct_items i
  where i.set_id = p.set_id and public.ct_market(i.lang) = p.market
);


-- ---------------------------------------------------------------------
-- 7. Rechte (anon bekommt nichts; die App arbeitet immer angemeldet)
-- ---------------------------------------------------------------------

revoke all on public.ct_sets, public.ct_cards, public.ct_prices, public.ct_price_history,
  public.ct_fx_rates, public.ct_psa_prices, public.ct_job_runs, public.ct_settings,
  public.ct_items, public.ct_manual_prices, public.ct_value_snapshots,
  public.ct_my_cards, public.ct_my_sets, public.ct_my_prices, public.ct_my_set_prices
  from anon;

grant select on public.ct_sets, public.ct_cards, public.ct_prices, public.ct_price_history,
  public.ct_fx_rates, public.ct_psa_prices, public.ct_job_runs, public.ct_value_snapshots,
  public.ct_my_cards, public.ct_my_sets, public.ct_my_prices, public.ct_my_set_prices
  to authenticated;
grant insert, update on public.ct_sets, public.ct_cards, public.ct_prices to authenticated;
grant select, insert, update, delete on public.ct_settings, public.ct_items, public.ct_manual_prices
  to authenticated;

grant all on public.ct_sets, public.ct_cards, public.ct_prices, public.ct_price_history,
  public.ct_fx_rates, public.ct_psa_prices, public.ct_job_runs, public.ct_settings,
  public.ct_items, public.ct_manual_prices, public.ct_value_snapshots
  to service_role;
grant select on public.ct_my_cards, public.ct_my_sets, public.ct_my_prices, public.ct_my_set_prices
  to service_role;
grant usage, select on sequence public.ct_job_runs_id_seq to service_role;

grant execute on function public.ct_market(text) to authenticated, service_role;


-- ---------------------------------------------------------------------
-- 8. Storage: privater Bucket für eigene Kartenfotos
--    Pfad: {user_id}/{item_id}.webp – jeder sieht nur seinen Ordner.
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ct-photos', 'ct-photos', false, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ct_photos_select on storage.objects;
create policy ct_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists ct_photos_insert on storage.objects;
create policy ct_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists ct_photos_update on storage.objects;
create policy ct_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists ct_photos_delete on storage.objects;
create policy ct_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Fertig. Kontrolle: select count(*) from public.ct_items;  → 0
