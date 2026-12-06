import { signal } from '@preact/signals'

export interface Toast {
  id: number
  text: string
  kind: 'ok' | 'error' | 'info'
  action?: { label: string; run: () => void }
}

export const toasts = signal<Toast[]>([])
let nextId = 1

export function toast(text: string, kind: Toast['kind'] = 'ok', action?: Toast['action'], ms = 3500): void {
  const t: Toast = { id: nextId++, text, kind, action }
  toasts.value = [...toasts.value.slice(-2), t]
  setTimeout(() => dismissToast(t.id), action ? ms + 2500 : ms)
}

export function dismissToast(id: number): void {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}

/** Kleiner Speicher für UI-Vorlieben (Filter, letzte Schnellerfassung …). */
export function loadPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`ct:pref:${key}`)
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback
  } catch {
    return fallback
  }
}

export function savePref<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`ct:pref:${key}`, JSON.stringify(value))
  } catch {
    /* voll oder gesperrt */
  }
}
