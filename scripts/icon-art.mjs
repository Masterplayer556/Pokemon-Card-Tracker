// Quelle für App-Icon, Favicon und Login-Logo (eine Zeichnung, mehrere Ausgaben).
// Motiv: Kartenfächer mit Holo-Karte und Pokédex-Linse, Wert-Trend als Abzeichen,
// Hintergrund mit Linsen-Ringen und Scharnier-Kante wie die Kopfzeile der App.

const defs = (p) => `
  <defs>
    <radialGradient id="${p}bg" cx="26%" cy="14%" r="105%">
      <stop offset="0" stop-color="#ff9447"/>
      <stop offset=".38" stop-color="#f2461b"/>
      <stop offset=".78" stop-color="#c8180f"/>
      <stop offset="1" stop-color="#93091c"/>
    </radialGradient>
    <linearGradient id="${p}hinge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8e0d0d"/>
      <stop offset="1" stop-color="#5c0711"/>
    </linearGradient>
    <linearGradient id="${p}back" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4f8dff"/>
      <stop offset=".55" stop-color="#3a4fe0"/>
      <stop offset="1" stop-color="#6d28d9"/>
    </linearGradient>
    <linearGradient id="${p}holo" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff7eb6"/>
      <stop offset=".26" stop-color="#ffd166"/>
      <stop offset=".5" stop-color="#7ef0c4"/>
      <stop offset=".74" stop-color="#69c3ff"/>
      <stop offset="1" stop-color="#b18cff"/>
    </linearGradient>
    <linearGradient id="${p}sheen" x1="0" y1="0" x2="1" y2="1">
      <stop offset=".3" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".48" stop-color="#fff" stop-opacity=".55"/>
      <stop offset=".6" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="${p}lens" cx="38%" cy="34%" r="70%">
      <stop offset="0" stop-color="#e6f6ff"/>
      <stop offset=".28" stop-color="#7cc8ff"/>
      <stop offset=".75" stop-color="#1f6fd1"/>
      <stop offset="1" stop-color="#0b3a85"/>
    </radialGradient>
    <linearGradient id="${p}coin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffe082"/>
      <stop offset=".5" stop-color="#ffc21a"/>
      <stop offset="1" stop-color="#f08c00"/>
    </linearGradient>
    <filter id="${p}shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#3a0006" flood-opacity=".45"/>
    </filter>
    <filter id="${p}soft" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#3a0006" flood-opacity=".4"/>
    </filter>
  </defs>`

/** Hintergrund (vollflächig; iOS/Android schneiden die Ecken selbst ab). */
const background = (p) => `
  <rect width="512" height="512" fill="url(#${p}bg)"/>
  <g fill="none" stroke="#fff">
    <circle cx="262" cy="232" r="138" stroke-opacity=".10" stroke-width="16"/>
    <circle cx="262" cy="232" r="196" stroke-opacity=".07" stroke-width="14"/>
    <circle cx="262" cy="232" r="256" stroke-opacity=".05" stroke-width="12"/>
  </g>
  <g fill="#fff" fill-opacity=".16">
    <circle cx="58" cy="58" r="5"/><circle cx="86" cy="58" r="5"/><circle cx="114" cy="58" r="5"/>
    <circle cx="58" cy="86" r="5"/><circle cx="86" cy="86" r="5"/>
    <circle cx="58" cy="114" r="5"/>
  </g>
  <path d="M0 384H300l34 38H512V512H0Z" fill="url(#${p}hinge)" fill-opacity=".72"/>
  <path d="M0 384H300l34 38H512" fill="none" stroke="#ff9a7a" stroke-opacity=".45" stroke-width="4"/>`

/** Kartenfächer + Abzeichen, Mittelpunkt ca. (256, 256). */
const art = (p, { badge = true } = {}) => `
  <g filter="url(#${p}shadow)">
    <g transform="rotate(-16 196 270)">
      <rect x="110" y="140" width="172" height="240" rx="18" fill="#fff"/>
      <rect x="120" y="150" width="152" height="220" rx="12" fill="url(#${p}back)"/>
      <circle cx="196" cy="260" r="58" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="8"/>
      <circle cx="196" cy="260" r="36" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="8"/>
      <path d="M196 236c3 15 9 21 24 24-15 3-21 9-24 24-3-15-9-21-24-24 15-3 21-9 24-24z" fill="#fff" fill-opacity=".75"/>
    </g>
    <g transform="rotate(9 296 250)">
      <rect x="198" y="112" width="196" height="276" rx="20" fill="#fff"/>
      <rect x="214" y="128" width="164" height="150" rx="12" fill="url(#${p}holo)"/>
      <rect x="214" y="128" width="164" height="150" rx="12" fill="url(#${p}sheen)"/>
      <circle cx="296" cy="203" r="50" fill="#fff"/>
      <circle cx="296" cy="203" r="40" fill="url(#${p}lens)"/>
      <ellipse cx="282" cy="188" rx="13" ry="9" fill="#fff" fill-opacity=".85" transform="rotate(-30 282 188)"/>
      <rect x="216" y="298" width="112" height="16" rx="8" fill="#e3e5ec"/>
      <rect x="216" y="328" width="76" height="16" rx="8" fill="#e3e5ec"/>
      <path d="M236 140c2 10 6 14 16 16-10 2-14 6-16 16-2-10-6-14-16-16 10-2 14-6 16-16z" fill="#fff"/>
      <path d="M356 246c1.5 7 4 9.5 11 11-7 1.5-9.5 4-11 11-1.5-7-4-9.5-11-11 7-1.5 9.5-4 11-11z" fill="#fff" fill-opacity=".9"/>
    </g>
  </g>
  ${
    badge
      ? `<g filter="url(#${p}soft)">
    <circle cx="384" cy="388" r="64" fill="#fff"/>
    <circle cx="384" cy="388" r="53" fill="url(#${p}coin)"/>
    <path d="M352 408l22-22 14 13 26-28" fill="none" stroke="#7a2e00" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M396 368h22v22" fill="none" stroke="#7a2e00" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`
      : ''
  }`

/** App-Icon. `scale` < 1 verkleinert das Motiv (maskierbare Icons: sichere Zone). */
export function iconSvg({ scale = 1, size = 512, id = 'i' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">
  ${defs(id)}
  ${background(id)}
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${art(id)}</g>
</svg>`
}

/** Favicon: abgerundet, Motiv etwas grösser (bei 16–32 px zählt jedes Pixel). */
export function faviconSvg() {
  const p = 'f'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${defs(p)}
  <clipPath id="fclip"><rect width="512" height="512" rx="112"/></clipPath>
  <g clip-path="url(#fclip)">
    <rect width="512" height="512" fill="url(#${p}bg)"/>
    <g fill="none" stroke="#fff"><circle cx="262" cy="232" r="170" stroke-opacity=".09" stroke-width="22"/></g>
    <g transform="translate(256 262) scale(1.12) translate(-256 -256)">${art(p)}</g>
  </g>
</svg>`
}

/** Motiv ohne Hintergrund (Login-Kopf). */
export function logoSvg() {
  const p = 'l'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="96 96 352 352">${defs(p)}${art(p)}</svg>`
}
