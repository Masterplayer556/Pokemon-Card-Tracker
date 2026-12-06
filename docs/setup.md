# Setup – Card Tracker

Einmalige Schritte, damit die App läuft. Reihenfolge egal, ausser bei Schritt 5.

Supabase-Projekt: **Multiprojekt: Kalender (CC), Gaming Bibliothek** (`vvgvlrwhnirooxoukbze`)

## 1. GitHub Pages einschalten

<https://github.com/Masterplayer556/Pokemon-Card-Tracker/settings/pages>

- "Build and deployment" → **Source: GitHub Actions**

Die App ist danach erreichbar unter <https://masterplayer556.github.io/Pokemon-Card-Tracker/>.

## 2. Secrets für den täglichen Preis-Job

<https://github.com/Masterplayer556/Pokemon-Card-Tracker/settings/secrets/actions> → "New repository secret"

| Name | Wert |
|---|---|
| `SUPABASE_URL` | `https://vvgvlrwhnirooxoukbze.supabase.co` |
| `SUPABASE_SERVICE_KEY` | service_role-Key |

Den service_role-Key findest du unter
<https://supabase.com/dashboard/project/vvgvlrwhnirooxoukbze/settings/api-keys>
→ Tab "Legacy API Keys" → `service_role` → "Reveal".

> Der service_role-Key umgeht RLS. Er gehört nur in die GitHub-Secrets (später auf den Pi),
> nie in den Code oder ins Frontend. Das Frontend nutzt nur den öffentlichen anon key (in `.env`).

## 3. Redirect-URL (für "Passwort vergessen")

<https://supabase.com/dashboard/project/vvgvlrwhnirooxoukbze/auth/url-configuration>

- "Redirect URLs" → "Add URL": `https://masterplayer556.github.io/**`

## 4. Datenbank anlegen (SQL)

1. Öffne den SQL Editor: <https://supabase.com/dashboard/project/vvgvlrwhnirooxoukbze/sql/new>
2. Kopiere nacheinander den ganzen Inhalt jeder Datei in
   [`supabase/migrations/`](../supabase/migrations/), in der Reihenfolge der Dateinamen
   (auf GitHub: Button "Copy raw file" oben rechts):
   - `20261206120000_ct_init.sql` (Tabellen, Regeln, Bucket)
   - `20261206170000_ct_security.sql` (nur echte Konten, keine anonymen Logins)
   - `20261206170100_ct_set_prices_avg30.sql` (30-Tage-Schnitt für Set-Kosten)
3. Jeweils einfügen → **Run**.
   - Falls Supabase warnt ("destructive operations" wegen `drop policy if exists`): bestätigen.
     Es werden nur Card-Tracker-Regeln (Präfix `ct_`) neu angelegt, nichts von deinen anderen Apps.
4. Kontrolle:
   - Table Editor: Tabellen `ct_items`, `ct_prices`, … sind da.
   - Storage: Bucket `ct-photos` (privat) ist da.

Das Skript darf mehrfach laufen. Neue Versionen kommen als weitere Dateien in `supabase/migrations/`.

## 5. Preis-Job einmal von Hand starten (nach 2 und 4)

<https://github.com/Masterplayer556/Pokemon-Card-Tracker/actions/workflows/daily-prices.yml>
→ "Run workflow" → "Run workflow".

Danach läuft er automatisch jeden Tag um ca. 18 Uhr (Schweizer Zeit).

## 6. Auf dem iPhone installieren

1. In **Safari** <https://masterplayer556.github.io/Pokemon-Card-Tracker/> öffnen.
2. Teilen-Symbol → "Zum Home-Bildschirm".
3. Mit demselben Login wie in deinen anderen Apps anmelden.
