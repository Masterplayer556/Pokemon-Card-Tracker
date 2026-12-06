# PSA-Preise nach dem Pi-Umzug

Kurzanleitung, damit wir die PSA-Werte nach dem Umzug auf den Raspberry Pi 5 schnell einbauen.
In Version 1 ist dafür **nur das Datenmodell und ein ausgeblendeter Bereich im Kartendetail** vorbereitet.

## Was schon da ist

- **Tabelle `ct_psa_prices`** (Migration `20261206120000_ct_init.sql`):

  | Spalte | Bedeutung |
  |---|---|
  | `card_id` | TCGdex-Karten-ID, z. B. `base1-4` |
  | `market` | `intl` = englische Karte (gilt «≈ EN» auch für DE), `ja` = japanisch |
  | `day` | Datum des Werts |
  | `raw` | ungegradeter Verkaufspreis laut Quelle (optional) |
  | `psa8`, `psa9`, `psa10` | geschätzte Verkaufspreise |
  | `currency` | Standard `USD` |
  | `source` | Standard `pokemonpricetracker` |

  Lesen dürfen alle angemeldeten Nutzer, schreiben nur der Job (service_role).

- **Kartendetail** (`src/screens/CardDetail.tsx`, Komponente `PsaSection`): lädt die neuste Zeile für
  `card_id` + `market`. Ohne Daten bleibt der Bereich **unsichtbar**. Mit Daten zeigt er:
  - Rohwert (unser Rohpreis, sonst `raw` der Quelle)
  - PSA 8, 9 und 10, jeweils mit Differenz zum Rohwert (▲/▼)
  - bei DE-Karten den Hinweis **«≈ EN»** (Wert der englischen Version)

Sobald der Job Zeilen schreibt, erscheint der Bereich automatisch. Am Frontend muss nichts geändert werden.

## Quelle: PokemonPriceTracker-API

- Doku: <https://www.pokemonpricetracker.com/docs>, Basis-URL `https://www.pokemonpricetracker.com/api/v2`
- Preise aus **eBay-Verkäufen**, nur **EN und JP**. DE-Karten bekommen den EN-Wert («≈ EN»), CN/TW gar keinen.
- Gegradete Verkäufe laut Doku über `GET /cards?tcgPlayerId={id}&includeEbay=true`.
- Free Tier: ca. **100 Credits pro Tag**.

**Vor dem Bau prüfen:**

1. Wie viele Credits kostet ein Aufruf mit `includeEbay`?
2. Ist `includeEbay` im Free Tier erlaubt? Eine Produktseite nennt gegradete Daten nur für bezahlte Pläne.
3. Laut FAQ werden die PSA-Preise nur **wöchentlich** aktualisiert. Häufiger abfragen bringt also nichts.

**Zuordnung Karte → API:** TCGdex liefert die TCGplayer-Produkt-ID mit:

- `pricing.tcgplayer.<variante>.productId`
- `variants_detailed[].thirdParty.tcgplayer`

Damit lässt sich jede EN-Karte eindeutig der API zuordnen.

## Job auf dem Pi

Neues Skript `scripts/psa-job.ts`, gleicher Aufbau wie `scripts/daily-job.ts`:

```
SUPABASE_URL=http://localhost:8000 \
SUPABASE_SERVICE_KEY=… \
PPT_API_KEY=… \
npx tsx scripts/psa-job.ts
```

- **Der API-Key bleibt nur auf dem Pi.** Er gehört in eine `.env`-Datei mit Rechten `600` und nie ins Repo, ins Frontend oder in GitHub.
- Cron, z. B. täglich um 03:15 Uhr:
  `15 3 * * * cd /opt/card-tracker && /usr/bin/npx tsx scripts/psa-job.ts >> /var/log/ct-psa.log 2>&1`

### Credits sparen (Reihum-Aktualisierung)

1. Karten bestimmen: alle eigenen Karten mit `lang` in `de`, `en`, `ja` → Markt `intl` bzw. `ja`, ohne Duplikate.
2. Pro Karte das letzte `ct_psa_prices.day` lesen. **Älteste zuerst** (nie geholt = ganz vorne).
3. Tagesbudget: `BUDGET = 90` Credits, also 10 Reserve unter dem Limit von 100. Für jede Karte die Kosten des Aufrufs
   abziehen. Ist das Budget aufgebraucht, aufhören. **Das Limit wird nie überschritten.**
4. Karten, die jünger als 7 Tage sind, überspringen. So wird jede Karte etwa **1× pro Woche** aktualisiert.
   Bei rund 400 Karten und einem Credit pro Aufruf reicht das gut.
5. Antwortet die API mit 429 oder «Limit erreicht», sofort aufhören und am nächsten Tag weitermachen.
6. Ergebnis als neue Zeile `(card_id, market, day=heute, psa8, psa9, psa10, raw, currency)` speichern.
   Alte Zeilen bleiben stehen, so entsteht auch ein PSA-Verlauf.
7. Lauf in `ct_job_runs` protokollieren (`job = 'psa'`), mit verbrauchten Credits und Anzahl Karten.

## Täglicher Preis-Job auf dem Pi

Der bestehende Job läuft dort unverändert. Nur Umgebungsvariablen und Cron sind neu:

```
# /opt/card-tracker/.env  (chmod 600)
SUPABASE_URL=http://localhost:8000
SUPABASE_SERVICE_KEY=…

# crontab -e   (18:07 Uhr Schweizer Zeit)
7 18 * * * cd /opt/card-tracker && set -a && . ./.env && set +a && npm run job >> /var/log/ct-daily.log 2>&1
```

Danach den Workflow «Tägliche Preise» in GitHub deaktivieren (Actions → Workflow → «Disable workflow»).
Im Frontend in `.env` `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` auf den Pi umstellen.
