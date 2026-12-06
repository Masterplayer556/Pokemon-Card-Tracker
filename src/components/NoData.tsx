import { syncState } from '../state/store'
import { Spinner } from './ui'

/** Noch keine Daten (erster Start ohne Cache): Ladeanzeige bzw. Fehler statt leerer Inhalte. */
export function NoData() {
  const s = syncState.value
  if (s.state === 'offline') return <div class="empty">Offline – deine Sammlung wird geladen, sobald du wieder online bist.</div>
  if (s.state === 'error') return <div class="empty">Laden fehlgeschlagen{s.message ? `: ${s.message}` : '.'}</div>
  return <Spinner />
}
