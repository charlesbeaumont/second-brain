import {
  findPresetByName,
  parseThemeJson,
  THEME_PRESETS,
  themeToCssVars,
  type ThemeConfig,
} from '../../packages/core/themes.js'

const STORAGE_KEY = 'second-brain:theme:v1'

export type ThemePreference =
  | { mode: 'fixed'; theme: ThemeConfig }
  | { mode: 'system'; lightName: string; darkName: string }

const defaultPreference = (): ThemePreference => ({
  mode: 'system',
  lightName: 'Ember Light',
  darkName: 'Ember Dark',
})

// The iPhone syncs a fixed theme by preset name only
const parseFixedTheme = (raw: object): ThemeConfig | null => {
  try {
    return parseThemeJson(JSON.stringify(raw))
  } catch {
    const { name } = raw as { name?: unknown }
    return typeof name === 'string' ? (findPresetByName(name) ?? null) : null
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
    return {
      mode: 'system',
      lightName:
        typeof parsed.lightName === 'string' ? parsed.lightName : 'Ember Light',
      darkName:
        typeof parsed.darkName === 'string' ? parsed.darkName : 'Ember Dark',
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
  const targetName = systemDark ? pref.darkName : pref.lightName
  return (
    findPresetByName(targetName) ??
    THEME_PRESETS.find(
      (t) => t.appearance === (systemDark ? 'dark' : 'light'),
    ) ??
    THEME_PRESETS[0]!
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
