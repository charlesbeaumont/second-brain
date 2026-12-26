import {
  findPresetByName,
  parseThemeJson,
  presetFor,
  themeToCssVars,
  type ThemeConfig,
  type ThemeFamily,
} from '../../packages/core/themes.js'

const STORAGE_KEY = 'second-brain:theme:v1'

export type ThemePreference =
  | { mode: 'fixed'; theme: ThemeConfig }
  | { mode: 'system'; lightName: string; darkName: string }

export const systemPreference = (family: ThemeFamily): ThemePreference => ({
  mode: 'system',
  lightName: presetFor(family, 'light').name,
  darkName: presetFor(family, 'dark').name,
})

const defaultPreference = (): ThemePreference => systemPreference('Matcha')

// The iPhone syncs a fixed theme by preset name only
const parseFixedTheme = (raw: object): ThemeConfig | null => {
  const { name } = raw as { name?: unknown }
  const preset = typeof name === 'string' ? findPresetByName(name) : undefined
  if (preset) return preset
  try {
    return parseThemeJson(JSON.stringify(raw))
  } catch {
    return null
  }
}

export const parseThemePreference = (raw: unknown): ThemePreference | null => {
  if (!raw || typeof raw !== 'object') return null
  const parsed = raw as Partial<ThemePreference>
  if (
    parsed.mode === 'fixed' &&
    parsed.theme &&
    typeof parsed.theme === 'object'
  ) {
    const theme = parseFixedTheme(parsed.theme)
    return theme ? { mode: 'fixed', theme } : null
  }
  if (parsed.mode === 'system') {
    const named = (name: unknown, appearance: 'light' | 'dark') =>
      (typeof name === 'string' ? findPresetByName(name) : undefined) ??
      presetFor('Matcha', appearance)
    return {
      mode: 'system',
      lightName: named(parsed.lightName, 'light').name,
      darkName: named(parsed.darkName, 'dark').name,
    }
  }
  return null
}

export const loadThemePreference = (): ThemePreference => {
  if (typeof window === 'undefined') return defaultPreference()
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultPreference()
    return parseThemePreference(JSON.parse(raw)) ?? defaultPreference()
  } catch {
    // ignore corrupt storage
  }
  return defaultPreference()
}

export const saveThemePreference = (pref: ThemePreference): void => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pref))
  } catch {
    // ignore storage quota errors
  }
}

export const resolveActiveTheme = (
  pref: ThemePreference,
  systemDark: boolean,
): ThemeConfig => {
  if (pref.mode === 'fixed') return pref.theme
  return (
    findPresetByName(systemDark ? pref.darkName : pref.lightName) ??
    presetFor('Matcha', systemDark ? 'dark' : 'light')
  )
}

export const applyThemeToDocument = (theme: ThemeConfig): void => {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = theme.appearance
  const vars = themeToCssVars(theme)
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value)
  }
}
