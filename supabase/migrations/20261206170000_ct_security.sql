-- =====================================================================
-- Card Tracker – Datenbank, Version 1.1: Sicherheit
--
-- Ausführen: wie 20261206120000_ct_init.sql (SQL Editor → einfügen → Run).
-- Idempotent, darf mehrfach laufen. Setzt die Init-Migration voraus.
--
-- Hintergrund: Das Supabase-Projekt wird mit anderen Apps geteilt, in denen
-- die anonyme Anmeldung aktiv ist. Ein anonymes Login bekommt ebenfalls die
-- Rolle "authenticated". Ohne diese Migration könnte damit jeder (nur mit
-- dem öffentlichen anon key aus der App) globale Preise, Karten und Sets
-- ändern oder massenhaft Exemplare anlegen, die der tägliche Job verarbeitet.
-- Ab jetzt gilt im Card Tracker nur noch ein echtes Konto (E-Mail-Login).
-- =====================================================================


-- Echtes Konto (kein anonymes Login)?
create or replace function public.ct_is_real_user()
returns boolean
language sql
stable
set search_path = ''
as $$
  select auth.uid() is not null
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

revoke all on function public.ct_is_real_user() from public, anon;
grant execute on function public.ct_is_real_user() to authenticated, service_role;


-- ---------------------------------------------------------------------
-- Katalog-Caches: lesen und ergänzen nur mit echtem Konto.
-- fetched_at darf nicht in der Zukunft liegen (sonst würde der Job die
-- Zeile nie mehr auffrischen).
-- ---------------------------------------------------------------------

drop policy if exists ct_sets_read on public.ct_sets;
create policy ct_sets_read on public.ct_sets for select to authenticated
  using ((select public.ct_is_real_user()));
drop policy if exists ct_sets_insert on public.ct_sets;
create policy ct_sets_insert on public.ct_sets for insert to authenticated
  with check ((select public.ct_is_real_user()) and updated_at <= now() + interval '1 hour');
drop policy if exists ct_sets_update on public.ct_sets;
create policy ct_sets_update on public.ct_sets for update to authenticated
  using ((select public.ct_is_real_user()))
  with check ((select public.ct_is_real_user()) and updated_at <= now() + interval '1 hour');

drop policy if exists ct_cards_read on public.ct_cards;
create policy ct_cards_read on public.ct_cards for select to authenticated
  using ((select public.ct_is_real_user()));
drop policy if exists ct_cards_insert on public.ct_cards;
create policy ct_cards_insert on public.ct_cards for insert to authenticated
  with check ((select public.ct_is_real_user()));
drop policy if exists ct_cards_update on public.ct_cards;
create policy ct_cards_update on public.ct_cards for update to authenticated
  using ((select public.ct_is_real_user()))
  with check ((select public.ct_is_real_user()));

drop policy if exists ct_prices_read on public.ct_prices;
create policy ct_prices_read on public.ct_prices for select to authenticated
  using ((select public.ct_is_real_user()));
drop policy if exists ct_prices_insert on public.ct_prices;
create policy ct_prices_insert on public.ct_prices for insert to authenticated
  with check ((select public.ct_is_real_user()) and fetched_at <= now() + interval '1 hour');
drop policy if exists ct_prices_update on public.ct_prices;
create policy ct_prices_update on public.ct_prices for update to authenticated
  using ((select public.ct_is_real_user()))
  with check ((select public.ct_is_real_user()) and fetched_at <= now() + interval '1 hour');

drop policy if exists ct_price_history_read on public.ct_price_history;
create policy ct_price_history_read on public.ct_price_history for select to authenticated
  using ((select public.ct_is_real_user()));

drop policy if exists ct_fx_rates_read on public.ct_fx_rates;
create policy ct_fx_rates_read on public.ct_fx_rates for select to authenticated
  using ((select public.ct_is_real_user()));

drop policy if exists ct_psa_prices_read on public.ct_psa_prices;
create policy ct_psa_prices_read on public.ct_psa_prices for select to authenticated
  using ((select public.ct_is_real_user()));

drop policy if exists ct_job_runs_read on public.ct_job_runs;
create policy ct_job_runs_read on public.ct_job_runs for select to authenticated
  using ((select public.ct_is_real_user()));


-- ---------------------------------------------------------------------
-- Persönliche Tabellen: nur eigene Zeilen und nur mit echtem Konto.
-- ---------------------------------------------------------------------

drop policy if exists ct_settings_own on public.ct_settings;
create policy ct_settings_own on public.ct_settings for all to authenticated
  using ((select auth.uid()) = user_id and (select public.ct_is_real_user()))
  with check ((select auth.uid()) = user_id and (select public.ct_is_real_user()));

drop policy if exists ct_items_own on public.ct_items;
create policy ct_items_own on public.ct_items for all to authenticated
  using ((select auth.uid()) = user_id and (select public.ct_is_real_user()))
  with check ((select auth.uid()) = user_id and (select public.ct_is_real_user()));

drop policy if exists ct_manual_prices_own on public.ct_manual_prices;
create policy ct_manual_prices_own on public.ct_manual_prices for all to authenticated
  using ((select auth.uid()) = user_id and (select public.ct_is_real_user()))
  with check ((select auth.uid()) = user_id and (select public.ct_is_real_user()));

drop policy if exists ct_value_snapshots_read_own on public.ct_value_snapshots;
create policy ct_value_snapshots_read_own on public.ct_value_snapshots for select to authenticated
  using ((select auth.uid()) = user_id and (select public.ct_is_real_user()));

-- Nur der Job (service_role) schreibt Verlauf, Kurse, PSA, Job-Protokoll und
-- Snapshots. Supabase gibt "authenticated" standardmässig alle Rechte; RLS
-- blockt das zwar schon, die Rechte werden hier trotzdem entzogen.
revoke insert, update, delete, truncate on public.ct_price_history, public.ct_fx_rates,
  public.ct_psa_prices, public.ct_job_runs, public.ct_value_snapshots from authenticated;
revoke delete, truncate on public.ct_sets, public.ct_cards, public.ct_prices from authenticated;


-- ---------------------------------------------------------------------
-- Storage: Kartenfotos nur mit echtem Konto.
-- ---------------------------------------------------------------------

drop policy if exists ct_photos_select on storage.objects;
create policy ct_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
         and (select public.ct_is_real_user()));

drop policy if exists ct_photos_insert on storage.objects;
create policy ct_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.ct_is_real_user()));

drop policy if exists ct_photos_update on storage.objects;
create policy ct_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
         and (select public.ct_is_real_user()))
  with check (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.ct_is_real_user()));

drop policy if exists ct_photos_delete on storage.objects;
create policy ct_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ct-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
         and (select public.ct_is_real_user()));
