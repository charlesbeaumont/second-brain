export type ThemeAppearance = 'light' | 'dark'

export type ThemeConfig = {
  name: string
  appearance: ThemeAppearance
  bg: string
  surface: string
  surfaceHover: string
  surfaceActive: string
  border: string
  borderStrong: string
  fg: string
  fgSecondary: string
  fgDim: string
  accent: string
  chips: {
    person: string
    project: string
    topic: string
    decision: string
  }
}

// One set: every family shares label colors and brightness steps, only the tint differs
const LIGHT_CHIPS = {
  person: '#B0566C',
  project: '#4A6596',
  topic: '#B0672F',
  decision: '#77598C',
} as const

const DARK_CHIPS = {
  person: '#D98C9E',
  project: '#8DA5D8',
  topic: '#D6A066',
  decision: '#B096C8',
} as const

export const THEME_FAMILIES = ['Matcha', 'Washi', 'Nami'] as const
export type ThemeFamily = (typeof THEME_FAMILIES)[number]

export const THEME_PRESETS: readonly ThemeConfig[] = [
  {
    name: 'Matcha Light',
    appearance: 'light',
    bg: '#F5F6EE',
    surface: '#FEFEFA',
    surfaceHover: '#EBEDE0',
    surfaceActive: '#E0E4D3',
    border: '#E1E4D5',
    borderStrong: '#C8CDB8',
    fg: '#232A22',
    fgSecondary: '#586252',
    fgDim: '#848D7C',
    accent: '#4D734F',
    chips: LIGHT_CHIPS,
  },
  {
    name: 'Matcha Dark',
    appearance: 'dark',
    bg: '#121511',
    surface: '#1A1E18',
    surfaceHover: '#232820',
    surfaceActive: '#2D332A',
    border: '#282E25',
    borderStrong: '#3E4639',
    fg: '#E9ECE2',
    fgSecondary: '#A3AB99',
    fgDim: '#6F7768',
    accent: '#9CB987',
    chips: DARK_CHIPS,
  },
  {
    name: 'Washi Light',
    appearance: 'light',
    bg: '#F9F5EC',
    surface: '#FFFDF8',
    surfaceHover: '#F0EADD',
    surfaceActive: '#E7DFCE',
    border: '#E6DECE',
    borderStrong: '#CFC4AF',
    fg: '#2B2520',
    fgSecondary: '#675D52',
    fgDim: '#958A7C',
    accent: '#9A4B34',
    chips: LIGHT_CHIPS,
  },
  {
    name: 'Washi Dark',
    appearance: 'dark',
    bg: '#161311',
    surface: '#1F1B18',
    surfaceHover: '#292420',
    surfaceActive: '#342D28',
    border: '#2E2823',
    borderStrong: '#473E37',
    fg: '#EFE8DE',
    fgSecondary: '#AEA297',
    fgDim: '#786D63',
    accent: '#D0806A',
    chips: DARK_CHIPS,
  },
  {
    name: 'Nami Light',
    appearance: 'light',
    bg: '#F3F5F8',
    surface: '#FDFEFF',
    surfaceHover: '#E8ECF2',
    surfaceActive: '#DCE2EB',
    border: '#DEE4EC',
    borderStrong: '#C3CCD9',
    fg: '#1F2733',
    fgSecondary: '#556073',
    fgDim: '#838D9E',
    accent: '#3A5A8C',
    chips: LIGHT_CHIPS,
  },
  {
    name: 'Nami Dark',
    appearance: 'dark',
    bg: '#11141A',
    surface: '#191D25',
    surfaceHover: '#222732',
    surfaceActive: '#2C3340',
    border: '#272D39',
    borderStrong: '#3D4556',
    fg: '#E6E9EF',
    fgSecondary: '#9EA7B6',
    fgDim: '#6B7484',
    accent: '#85A0D6',
    chips: DARK_CHIPS,
  },
]

// Names saved by earlier versions and by the iPhone app
const RENAMED_PRESETS: Record<string, string> = {
  'Kyoto Matcha': 'Matcha Light',
  'Washi Bengara': 'Washi Light',
  'Kanagawa Lotus': 'Washi Light',
  'Claude Warm': 'Washi Light',
  'Rosé Pine Dawn': 'Washi Light',
  'Ember Light': 'Washi Light',
  'Ember Dark': 'Washi Dark',
  'Catppuccin Latte': 'Nami Light',
  'Things Paper': 'Nami Light',
  'Kanagawa Wave': 'Nami Dark',
  'Tokyo Night': 'Nami Dark',
  'Linear Dark': 'Nami Dark',
  'Catppuccin Mocha': 'Nami Dark',
  'Rosé Pine Moon': 'Nami Dark',
  'Nord Soft': 'Nami Dark',
}

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/

const hexToRgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const rgbToHex = (r: number, g: number, b: number): string => {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return (
    '#' +
    ((1 << 24) | (clamp(r) << 16) | (clamp(g) << 8) | clamp(b))
      .toString(16)
      .slice(1)
      .toUpperCase()
  )
}

export const mixHex = (
  from: string,
  toward: string,
  fraction: number,
): string => {
  const [r1, g1, b1] = hexToRgb(from)
  const [r2, g2, b2] = hexToRgb(toward)
  return rgbToHex(
    r1 + (r2 - r1) * fraction,
    g1 + (g2 - g1) * fraction,
    b1 + (b2 - b1) * fraction,
  )
}

const deriveChip = (
  hue: string,
  theme: ThemeConfig,
): { bg: string; fg: string } => {
  const isDark = theme.appearance === 'dark'
  return {
    bg: mixHex(hue, theme.bg, isDark ? 0.72 : 0.85),
    fg: mixHex(hue, theme.fg, isDark ? 0.35 : 0.25),
  }
}

const contrast = (a: string, b: string): number => {
  const luminance = (hex: string) => {
    const [r, g, bl] = hexToRgb(hex).map((v) => {
      const c = v / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ]
  return (hi + 0.05) / (lo + 0.05)
}

const readable = (color: string, theme: ThemeConfig, min: number): string => {
  let out = color
  for (let i = 1; i <= 50 && contrast(out, theme.bg) < min; i++) {
    out = mixHex(color, theme.fg, i / 50)
  }
  return out
}

export const themeToCssVars = (theme: ThemeConfig): Record<string, string> => {
  const isDark = theme.appearance === 'dark'
  const person = deriveChip(theme.chips.person, theme)
  const project = deriveChip(theme.chips.project, theme)
  const topic = deriveChip(theme.chips.topic, theme)
  const decision = deriveChip(theme.chips.decision, theme)
  const danger = isDark ? '#F07567' : '#C63B2D'

  return {
    '--bg': theme.bg,
    '--surface': theme.surface,
    '--surface-hover': theme.surfaceHover,
    '--surface-active': theme.surfaceActive,
    '--border': theme.border,
    '--border-strong': theme.borderStrong,
    '--fg': theme.fg,
    '--fg-secondary': readable(theme.fgSecondary, theme, 5.5),
    '--fg-dim': readable(theme.fgDim, theme, 4.5),
    '--accent': theme.accent,
    '--accent-bg': mixHex(theme.accent, theme.bg, isDark ? 0.76 : 0.86),
    '--accent-fg': isDark ? theme.bg : '#FFFFFF',
    '--accent-hover': mixHex(theme.accent, theme.fg, 0.14),
    '--danger': danger,
    '--danger-bg': mixHex(danger, theme.bg, isDark ? 0.78 : 0.88),
    '--mark-bg': isDark ? '#5A3D10' : '#FDE68A',
    '--mark-fg': theme.fg,
    '--chip-person-bg': person.bg,
    '--chip-person-fg': person.fg,
    '--chip-project-bg': project.bg,
    '--chip-project-fg': project.fg,
    '--chip-topic-bg': topic.bg,
    '--chip-topic-fg': topic.fg,
    '--chip-decision-bg': decision.bg,
    '--chip-decision-fg': decision.fg,
    '--chip-thread-bg': mixHex(theme.accent, theme.bg, isDark ? 0.78 : 0.88),
    '--chip-thread-fg': mixHex(theme.accent, theme.fg, isDark ? 0.32 : 0.2),
    '--chip-inbox-bg': theme.surfaceHover,
    '--chip-inbox-fg': theme.fgSecondary,
    '--shadow-popover': isDark
      ? '0 12px 28px rgba(0, 0, 0, 0.5), 0 1px 3px rgba(0, 0, 0, 0.35)'
      : '0 8px 24px rgba(20, 16, 12, 0.12), 0 1px 3px rgba(20, 16, 12, 0.08)',
  }
}

const assertHex = (value: unknown, key: string): string => {
  if (typeof value !== 'string' || !HEX_PATTERN.test(value.trim())) {
    throw new Error(
      `Theme field "${key}" must be a 6-digit hex color like #EFF1F5`,
    )
  }
  return value.trim()
}

export const parseThemeJson = (raw: string): ThemeConfig => {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    throw new Error(
      `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Theme must be a JSON object')
  }
  const obj = parsed as Record<string, unknown>
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim()
      : 'Custom Theme'
  const appearance =
    obj.appearance === 'light' || obj.appearance === 'dark'
      ? obj.appearance
      : null
  if (!appearance)
    throw new Error('Theme "appearance" must be "light" or "dark"')

  const chipsRaw = obj.chips
  if (!chipsRaw || typeof chipsRaw !== 'object') {
    throw new Error(
      'Theme "chips" must be an object with person, project, topic, decision hex colors',
    )
  }
  const chips = chipsRaw as Record<string, unknown>

  return {
    name,
    appearance,
    bg: assertHex(obj.bg, 'bg'),
    surface: assertHex(obj.surface, 'surface'),
    surfaceHover: assertHex(obj.surfaceHover, 'surfaceHover'),
    surfaceActive: assertHex(obj.surfaceActive, 'surfaceActive'),
    border: assertHex(obj.border, 'border'),
    borderStrong: assertHex(obj.borderStrong, 'borderStrong'),
    fg: assertHex(obj.fg, 'fg'),
    fgSecondary: assertHex(obj.fgSecondary, 'fgSecondary'),
    fgDim: assertHex(obj.fgDim, 'fgDim'),
    accent: assertHex(obj.accent, 'accent'),
    chips: {
      person: assertHex(chips.person, 'chips.person'),
      project: assertHex(chips.project, 'chips.project'),
      topic: assertHex(chips.topic, 'chips.topic'),
      decision: assertHex(chips.decision, 'chips.decision'),
    },
  }
}

export const findPresetByName = (name: string): ThemeConfig | undefined => {
  const current = RENAMED_PRESETS[name] ?? name
  return THEME_PRESETS.find((preset) => preset.name === current)
}

export const familyOf = (theme: ThemeConfig): ThemeFamily | null =>
  THEME_FAMILIES.find((family) => theme.name.startsWith(`${family} `)) ?? null

export const presetFor = (
  family: ThemeFamily,
  appearance: ThemeAppearance,
): ThemeConfig =>
  THEME_PRESETS.find(
    (preset) => familyOf(preset) === family && preset.appearance === appearance,
  )!
