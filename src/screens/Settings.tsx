import { useEffect, useState } from 'preact/hooks'
import { Chips, Field, Header, Sheet } from '../components/ui'
import { download, exportFilename, toCsv, toJson, type ExportRow } from '../lib/export'
import { formatDateTime, formatNumber } from '../lib/format'
import type { Condition, Currency, Lang } from '../lib/types'
import { CONDITION_LABEL, CONDITIONS, CURRENCIES, DEFAULT_CONDITION_FACTORS, DEFAULT_LANG_FACTORS, LANG_LABEL, LANGS } from '../lib/types'
import {
  auth,
  changePassword,
  clearLocalCache,
  currency,
  data,
  evaluated,
  fx,
  refresh,
  saveSettings,
  setName,
  settings,
  signOut,
  syncState,
} from '../state/store'
import { setThemePref, themePref, type ThemePref } from '../state/theme'
import { toast } from '../state/ui'


function FactorList<K extends string>(props: {
  keys: K[]
  labels: Record<K, string>
  values: Record<K, number>
  defaults: Record<K, number>
  onSave: (v: Record<K, number>) => Promise<boolean>
}) {
  const [draft, setDraft] = useState<Record<K, string>>(() => toDraft(props.values))
  useEffect(() => setDraft(toDraft(props.values)), [JSON.stringify(props.values)])

  function toDraft(v: Record<K, number>): Record<K, string> {
    const out = {} as Record<K, string>
    for (const k of props.keys) out[k] = String(Math.round((v[k] ?? 1) * 100))
    return out
  }

  const commit = (k: K, raw: string) => {
    if (raw.trim() === '') {
      // Leeres Feld (z. B. zum Neutippen geleert) ist keine Eingabe – nicht als 0 % speichern
      setDraft(toDraft(props.values))
      return
    }
    const n = Number(raw.replace(',', '.'))
    if (!Number.isFinite(n) || n < 0 || n > 200) {
      toast('Bitte 0–200 % eingeben', 'error')
      setDraft(toDraft(props.values))
      return
    }
    const next = { ...props.values, [k]: Math.round(n) / 100 }
    // Nicht gespeichert (z. B. offline): wieder den gespeicherten Wert zeigen
    if (next[k] !== props.values[k]) void props.onSave(next).then((ok) => ok || setDraft(toDraft(props.values)))
  }

  return (
    <div class="list">
      {props.keys.map((k) => (
        <label key={k} class="list-item" style={{ minHeight: '56px' }}>
          <div class="grow">
            <div class="title">{props.labels[k]}</div>
          </div>
          <div class="row" style={{ gap: '6px' }}>
            <input
              class="input num"
              style={{ width: '80px', textAlign: 'right' }}
              inputMode="numeric"
              value={draft[k]}
              onInput={(e) => setDraft({ ...draft, [k]: e.currentTarget.value })}
              onBlur={(e) => commit(k, e.currentTarget.value)}
              aria-label={`${props.labels[k]} in Prozent`}
            />
            <span class="muted">%</span>
          </div>
        </label>
      ))}
      <button class="list-item link" style={{ justifyContent: 'center' }} onClick={() => props.onSave({ ...props.defaults })}>
        Standard wiederherstellen
      </button>
    </div>
  )
}

/** Nach einem Sync ehrlich melden, ob er geklappt hat (refresh() selbst wirft nie). */
async function syncWithFeedback(run: () => Promise<void>, okText: string): Promise<void> {
  await run()
  // Ein verworfener Sync (lokale Änderung während des Ladens) startet sofort neu – abwarten
  for (let i = 0; i < 3 && syncState.value.state === 'syncing'; i++) await refresh()
  const s = syncState.value
  if (auth.value.offline || s.state === 'offline') toast('Offline – nicht synchronisiert.', 'error')
  else if (s.state === 'error') toast(`Synchronisieren fehlgeschlagen${s.message ? `: ${s.message}` : ''}`, 'error')
  else toast(okText)
}

export function Settings() {
  const s = settings.value
  const d = data.value
  const job = d?.lastJob
  const [pwOpen, setPwOpen] = useState(!!auth.value.recovery)
  const [pw, setPw] = useState('')
  const [pwError, setPwError] = useState<string | null>(null)

  useEffect(() => {
    if (auth.value.recovery) setPwOpen(true)
  }, [auth.value.recovery])

  const exportRows = (): ExportRow[] =>
    evaluated.value.map((e) => ({ ...e, setName: setName(e.item.set_id, e.item.lang) }))

  const doExport = async (kind: 'csv' | 'json') => {
    const cur = currency.value
    const content = kind === 'csv' ? toCsv(exportRows(), cur) : toJson(exportRows(), cur)
    const type = kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json'
    const name = exportFilename(kind)
    // iPhone: über das Teilen-Menü (Dateien, Mail …), sonst normaler Download
    const file = new File([content], name, { type })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    download(content, name, type)
  }

  return (
    <>
      <Header title="Einstellungen" />
      <div class="page">
        <section class="section">
          <h2 class="section-title">Darstellung</h2>
          <div class="theme-preview" role="radiogroup" aria-label="Darstellung">
            {(
              [
                ['system', 'Automatisch'],
                ['light', 'Hell'],
                ['dark', 'Dunkel'],
              ] as [ThemePref, string][]
            ).map(([v, label]) => (
              <button
                key={v}
                role="radio"
                aria-checked={themePref.value === v}
                class={`theme-option ${themePref.value === v ? 'active' : ''}`}
                onClick={() => setThemePref(v)}
              >
                <div class={`theme-swatch ${v}`}>
                  <i />
                  <b>
                    <span />
                    <span />
                    <span />
                  </b>
                </div>
                {label}
              </button>
            ))}
          </div>
          <div class="small muted" style={{ marginTop: '8px' }}>
            Automatisch folgt der Einstellung deines iPhones (Hell/Dunkel).
          </div>
        </section>

        <section class="section">
          <h2 class="section-title">Währung</h2>
          <Chips<Currency>
            value={s.currency}
            onChange={(c) => void saveSettings({ currency: c })}
            options={CURRENCIES.map((c) => ({ value: c, label: c }))}
          />
          <div class="small muted" style={{ marginTop: '8px' }}>
            Kurs {fx.value.day !== '1970-01-01' ? `vom ${fx.value.day.split('-').reverse().join('.')}` : '(Schätzung)'}: 1 EUR = CHF {formatNumber(fx.value.chf, 4)} = USD{' '}
            {formatNumber(fx.value.usd, 4)}
          </div>
        </section>

        <section class="section">
          <h2 class="section-title">
            Zustandsfaktoren <small>Wert = Rohpreis × Faktor</small>
          </h2>
          <FactorList<Condition>
            keys={CONDITIONS}
            labels={Object.fromEntries(CONDITIONS.map((c) => [c, `${c} – ${CONDITION_LABEL[c]}`])) as Record<Condition, string>}
            values={s.condition_factors}
            defaults={DEFAULT_CONDITION_FACTORS}
            onSave={(v) => saveSettings({ condition_factors: v })}
          />
        </section>

        <section class="section">
          <h2 class="section-title">
            Sprachfaktoren <small>nicht für manuelle Preise</small>
          </h2>
          <FactorList<Lang>
            keys={LANGS}
            labels={LANG_LABEL}
            values={s.lang_factors}
            defaults={DEFAULT_LANG_FACTORS}
            onSave={(v) => saveSettings({ lang_factors: v })}
          />
          <div class="small muted" style={{ marginTop: '8px' }}>
            Cardmarket trennt Preise nicht nach Sprache. Mit z. B. DE = 80 % werden deutsche Karten tiefer bewertet.
          </div>
        </section>

        <section class="section">
          <h2 class="section-title">Daten</h2>
          <div class="row">
            <button class="btn grow" onClick={() => void doExport('csv')}>
              Export CSV
            </button>
            <button class="btn grow" onClick={() => void doExport('json')}>
              Export JSON
            </button>
          </div>
          <div class="list" style={{ marginTop: '12px' }}>
            <div class="list-item">
              <div class="grow">
                <div class="title">Letztes Preis-Update</div>
                <div class="sub">
                  {job
                    ? `${formatDateTime(job.finished_at ?? job.started_at)} · ${job.status === 'ok' ? 'erfolgreich' : job.status === 'warning' ? 'mit Warnungen' : job.status === 'running' ? 'läuft' : 'fehlgeschlagen'}`
                    : 'noch nie – startet täglich um ca. 18 Uhr'}
                </div>
              </div>
            </div>
            <button class="list-item" onClick={() => void syncWithFeedback(refresh, 'Synchronisiert')}>
              <div class="grow title">Jetzt synchronisieren</div>
            </button>
            <button
              class="list-item"
              onClick={() => {
                if (confirm('Lokalen Cache (Bilder, Offline-Daten) leeren und neu laden?')) void syncWithFeedback(clearLocalCache, 'Cache geleert')
              }}
            >
              <div class="grow title">Lokalen Cache leeren</div>
            </button>
          </div>
        </section>

        <section class="section">
          <h2 class="section-title">Konto</h2>
          <div class="list">
            <div class="list-item">
              <div class="grow">
                <div class="title">Angemeldet</div>
                <div class="sub">{auth.value.email ?? '–'}</div>
              </div>
            </div>
            <button class="list-item" onClick={() => setPwOpen(true)}>
              <div class="grow title">Passwort ändern</div>
            </button>
            <button
              class="list-item"
              onClick={() => {
                if (confirm('Abmelden?')) void signOut()
              }}
            >
              <div class="grow title" style={{ color: 'var(--loss)' }}>
                Abmelden
              </div>
            </button>
          </div>
        </section>

        <p class="small muted center" style={{ marginTop: '28px' }}>
          Card Tracker {__APP_VERSION__} · Build {__BUILD_TIME__.slice(0, 10).split('-').reverse().join('.')}
          <br />
          Daten: <a href="https://tcgdex.dev">TCGdex</a> (Karten, Cardmarket, TCGplayer) · <a href="https://frankfurter.dev">Frankfurter</a> (EZB-Kurse)
        </p>
      </div>

      <Sheet open={pwOpen} title={auth.value.recovery ? 'Neues Passwort setzen' : 'Passwort ändern'} onClose={() => setPwOpen(false)}>
        <form
          class="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            if (pw.length < 8) {
              setPwError('Mindestens 8 Zeichen.')
              return
            }
            const err = await changePassword(pw)
            if (err) setPwError(err)
            else {
              setPw('')
              setPwOpen(false)
              toast('Passwort geändert')
            }
          }}
        >
          <Field label="Neues Passwort">
            <input class="input" type="password" autoComplete="new-password" value={pw} onInput={(e) => setPw(e.currentTarget.value)} />
          </Field>
          {pwError ? <div class="form-error">{pwError}</div> : null}
          <button class="btn primary block">Speichern</button>
        </form>
      </Sheet>
    </>
  )
}
