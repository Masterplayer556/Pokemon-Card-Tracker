# Card Tracker

Pokémon-Sammlung erfassen, bewerten und verfolgen – als PWA fürs iPhone.

**App:** <https://masterplayer556.github.io/Pokemon-Card-Tracker/>
(Safari → Teilen → «Zum Home-Bildschirm»)

## Funktionen

- **Erfassen:** Suche nach Name oder Nummer («Glurak», «4/102») und Schnellerfassung (Set + Sprache einmal wählen, dann nur
  noch Nummern tippen). Jedes Exemplar einzeln mit Sprache, Variante, Zustand (MT–PO), Kauf, Notiz und eigenem Foto.
- **Wert:** Rohpreis (Cardmarket Trend, sonst TCGplayer) × Zustandsfaktor × Sprachfaktor. Varianten werden getrennt
  bewertet, wenn die API das hergibt. Manuelle Preise (z. B. JP/CN) sind als «manuell» markiert.
- **Gewinn:** realisiert (verkauft) und nicht realisiert (Wert heute − Kaufpreis), Kurs vom Kauf- bzw. Verkaufstag.
- **Übersicht, Sammlung, Kartendetail, Sets** (Fortschritt, fehlende Karten, Kosten bis komplett) und **Einstellungen**
  (Währung CHF/EUR/USD, Faktoren, Export CSV/JSON).
- **Offline:** Sammlung und Kartenbilder bleiben auf dem Gerät gespeichert.

## Technik

| Teil | Wo |
|---|---|
| Frontend | Vite + Preact + TypeScript, PWA (`src/`), GitHub Pages |
| Daten | Supabase (Postgres, Auth, Storage), Tabellen `ct_*` mit RLS pro Nutzer |
| Täglicher Job | `scripts/daily-job.ts` – GitHub Actions, später Cron auf dem Pi |
| Quellen | [TCGdex](https://tcgdex.dev) (Karten, Bilder, Cardmarket/TCGplayer), [Frankfurter](https://frankfurter.dev) (EZB-Kurse) |

Gemeinsame Logik für App und Job: `src/lib/` (Varianten, Preise, Wechselkurse, Formate).
Der Erfassen-Ablauf ist für einen späteren Kamera-Scan vorbereitet: Ein Scanner liefert nur `CardRef {lang, setId, localId}`
→ `resolveByRef()` → derselbe Bestätigen-Dialog (`src/lib/catalog.ts`, `src/components/AddForm.tsx`).

## Einrichtung

Siehe [docs/setup.md](docs/setup.md): SQL ausführen, Secrets, GitHub Pages, Redirect-URL.

## Entwicklung

```
npm ci
npm run dev          # lokaler Server
npm test             # Unit-Tests
npm run test:live    # Tests gegen TCGdex/Frankfurter (Glurak 4/102 u. a.)
npm run typecheck
npm run build
SUPABASE_URL=… SUPABASE_SERVICE_KEY=… npm run job   # Preis-Job von Hand
```

## Nach dem Pi-Umzug

[docs/psa-nach-pi-umzug.md](docs/psa-nach-pi-umzug.md) – PSA-Preise, Cron-Jobs auf dem Pi.
