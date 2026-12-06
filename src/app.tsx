import { IconGear, IconGrid, IconHome, IconPlus, IconStack } from './components/icons'
import { Spinner, Toasts } from './components/ui'
import { Add } from './screens/Add'
import { CardDetail } from './screens/CardDetail'
import { Collection } from './screens/Collection'
import { Login } from './screens/Login'
import { Overview } from './screens/Overview'
import { SetDetail } from './screens/SetDetail'
import { Sets } from './screens/Sets'
import { Settings } from './screens/Settings'
import { go, paths, route, tabOf, type Tab } from './state/router'
import { auth } from './state/store'

const TABS: { tab: Tab; label: string; path: string; icon: typeof IconHome }[] = [
  { tab: 'overview', label: 'Übersicht', path: paths.overview(), icon: IconHome },
  { tab: 'collection', label: 'Sammlung', path: paths.collection(), icon: IconGrid },
  { tab: 'add', label: 'Hinzufügen', path: paths.add(), icon: IconPlus },
  { tab: 'sets', label: 'Sets', path: paths.sets(), icon: IconStack },
  { tab: 'settings', label: 'Einstellungen', path: paths.settings(), icon: IconGear },
]

function TabBar() {
  const active = tabOf(route.value)
  return (
    <nav class="tabbar" aria-label="Hauptnavigation">
      {TABS.map((t) => {
        const Icon = t.icon
        const isActive = active === t.tab
        return (
          <a
            key={t.tab}
            href={t.path}
            class={`tab ${isActive ? 'active' : ''} ${t.tab === 'add' ? 'tab-add' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault()
              // Erneut antippen → nach oben scrollen
              if (isActive && (route.value.name === t.tab || t.tab === 'overview')) window.scrollTo({ top: 0, behavior: 'smooth' })
              go(t.path)
            }}
          >
            {t.tab === 'add' ? (
              <span class="tab-add-circle">
                <Icon />
              </span>
            ) : (
              <span class="tab-icon">
                <Icon />
              </span>
            )}
            <span>{t.label}</span>
          </a>
        )
      })}
    </nav>
  )
}

function Screen() {
  const r = route.value
  switch (r.name) {
    case 'collection':
      return <Collection />
    case 'card':
      return <CardDetail key={`${r.lang}/${r.cardId}`} lang={r.lang} cardId={r.cardId} />
    case 'sets':
      return <Sets />
    case 'set':
      return <SetDetail key={`${r.market}/${r.setId}`} market={r.market} setId={r.setId} />
    case 'add':
      return <Add mode={r.mode} />
    case 'settings':
      return <Settings />
    default:
      return <Overview />
  }
}

export function App() {
  const a = auth.value
  if (a.status === 'loading') {
    return (
      <div style={{ paddingTop: '40vh' }}>
        <Spinner />
      </div>
    )
  }
  if (a.status === 'out') return <Login />
  return (
    <>
      <Screen />
      <TabBar />
      <Toasts />
    </>
  )
}
