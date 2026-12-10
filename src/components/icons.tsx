// Schlichte Linien-Icons (24×24, currentColor).

import type { SVGAttributes } from 'preact'

type P = SVGAttributes<SVGSVGElement>

const base = (children: preact.JSX.Element | preact.JSX.Element[], p: P) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
)

export const IconHome = (p: P) =>
  base(
    [<path key="a" d="M3 12h4l3-8 4 16 3-8h4" />],
    p,
  )
export const IconGrid = (p: P) =>
  base(
    [
      <rect key="a" x="3" y="3" width="7.5" height="10" rx="1.5" />,
      <rect key="b" x="13.5" y="3" width="7.5" height="10" rx="1.5" />,
      <path key="c" d="M3 17h18M3 21h18" />,
    ],
    p,
  )
export const IconStack = (p: P) =>
  base(
    [
      <rect key="a" x="7" y="3" width="13" height="17" rx="2" />,
      <path key="b" d="M4 7v12a2 2 0 0 0 2 2h9" />,
      <path key="c" d="M11 9h5M11 13h5" />,
    ],
    p,
  )
export const IconPlus = (p: P) => base([<path key="a" d="M12 5v14M5 12h14" />], p)
export const IconGear = (p: P) =>
  base(
    [
      <circle key="a" cx="12" cy="12" r="3" />,
      <path
        key="b"
        d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
      />,
    ],
    p,
  )
export const IconBack = (p: P) => base([<path key="a" d="M15 18l-6-6 6-6" />], p)
export const IconClose = (p: P) => base([<path key="a" d="M18 6L6 18M6 6l12 12" />], p)
export const IconSearch = (p: P) => base([<circle key="a" cx="11" cy="11" r="7" />, <path key="b" d="M21 21l-4.3-4.3" />], p)
export const IconFilter = (p: P) => base([<path key="a" d="M3 5h18M6 12h12M10 19h4" />], p)
export const IconCamera = (p: P) =>
  base(
    [
      <path key="a" d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />,
      <circle key="b" cx="12" cy="13.5" r="3.5" />,
    ],
    p,
  )
export const IconRefresh = (p: P) =>
  base([<path key="a" d="M20 11a8 8 0 1 0-2.3 5.7" />, <path key="b" d="M20 4v7h-7" />], p)
export const IconBolt = (p: P) => base([<path key="a" d="M13 2L4 14h7l-1 8 9-12h-7z" />], p)
export const IconChevron = (p: P) => base([<path key="a" d="M9 18l6-6-6-6" />], p)
export const IconTrash = (p: P) =>
  base([<path key="a" d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />], p)
export const IconWallet = (p: P) =>
  base(
    [
      <path key="a" d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4h-12A2.5 2.5 0 0 0 3 6.5v11A2.5 2.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />,
      <path key="b" d="M3 6.5A2.5 2.5 0 0 0 5.5 9H20v6h-4a3 3 0 0 1 0-6" />,
    ],
    p,
  )
export const IconGem = (p: P) =>
  base([<path key="a" d="M6 3h12l4 6-10 12L2 9z" />, <path key="b" d="M2 9h20M12 21L8 9l4-6 4 6z" />], p)
export const IconTrend = (p: P) => base([<path key="a" d="M3 17l6-6 4 4 8-8" />, <path key="b" d="M15 7h6v6" />], p)
export const IconCards = (p: P) =>
  base(
    [
      <rect key="a" x="8" y="3" width="12" height="16" rx="2" />,
      <path key="b" d="M5 6.5l-1.4.4a1.5 1.5 0 0 0-1 1.8l3.2 11.6a1.5 1.5 0 0 0 1.8 1l6.9-1.9" />,
    ],
    p,
  )
export const IconCheck = (p: P) => base([<circle key="a" cx="12" cy="12" r="9" />, <path key="b" d="M8 12.5l2.7 2.7L16 9.8" />], p)
