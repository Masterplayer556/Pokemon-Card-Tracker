import { useState } from 'preact/hooks'
import { Dex } from '../components/ui'
import { resetPassword, signIn } from '../state/store'

export function Logo(props: { size?: number }) {
  const s = props.size ?? 72
  return (
    <svg width={s} height={s} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="14" y="6" width="36" height="52" rx="5" fill="#fff" />
      <rect x="14" y="6" width="36" height="52" rx="5" fill="none" stroke="#1c1c1e" stroke-width="3" />
      <circle cx="32" cy="26" r="9" fill="#5ab3f0" stroke="#1c1c1e" stroke-width="3" />
      <circle cx="29" cy="23" r="2.5" fill="#fff" />
      <path d="M22 44h20M22 50h12" stroke="#1c1c1e" stroke-width="3" stroke-linecap="round" />
    </svg>
  )
}

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const submit = async (e: Event) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setError(await signIn(email, password))
    setBusy(false)
  }

  const forgot = async () => {
    if (!email.includes('@')) {
      setError('Gib zuerst deine E-Mail-Adresse ein.')
      return
    }
    setBusy(true)
    const err = await resetPassword(email)
    setBusy(false)
    if (err) setError(err)
    else setInfo('Wir haben dir einen Link zum Zurücksetzen geschickt.')
  }

  return (
    <div class="login">
      <div class="login-top">
        <Dex />
        <Logo />
        <h1>Card Tracker</h1>
        <div>Deine Pokémon-Sammlung</div>
      </div>
      <form class="login-form stack" onSubmit={submit}>
        <label class="field">
          <span>E-Mail</span>
          <input
            class="input"
            type="email"
            autoComplete="username"
            inputMode="email"
            value={email}
            onInput={(e) => setEmail(e.currentTarget.value)}
            required
          />
        </label>
        <label class="field">
          <span>Passwort</span>
          <input
            class="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onInput={(e) => setPassword(e.currentTarget.value)}
            required
          />
        </label>
        {error ? <div class="form-error">{error}</div> : null}
        {info ? <div class="notice">{info}</div> : null}
        <button class="btn primary block big" disabled={busy}>
          {busy ? 'Anmelden…' : 'Anmelden'}
        </button>
        <div class="center">
          <button type="button" class="link" onClick={forgot}>
            Passwort vergessen?
          </button>
        </div>
        <p class="small muted center">Gleiches Konto wie in deinen anderen Apps.</p>
      </form>
    </div>
  )
}
