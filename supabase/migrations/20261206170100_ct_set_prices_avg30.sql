-- =====================================================================
-- Card Tracker – Version 1.1: ct_my_set_prices liefert auch cm_avg30.
--
-- cheapestEur() nimmt den Cardmarket-30-Tage-Schnitt als dritte Quelle.
-- Ohne diese Spalte galten Karten mit nur einem 30-Tage-Schnitt in der
-- Set-Ansicht als "ohne Preis". Neue Spalten nur am Ende (create or replace).
-- Idempotent.
-- =====================================================================

create or replace view public.ct_my_set_prices
with (security_invoker = on) as
select p.card_id, p.market, p.variant, p.set_id, p.specific, p.cm_trend, p.tcp_market, p.cm_avg30
from public.ct_prices p
where exists (
  select 1 from public.ct_items i
  where i.set_id = p.set_id and public.ct_market(i.lang) = p.market
);

grant select on public.ct_my_set_prices to authenticated, service_role;
