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

export const THEME_PRESETS: readonly ThemeConfig[] = [
  {
    name: 'Ember Dark',
    appearance: 'dark',
    bg: '#120C10',
    surface: '#1B1318',
    surfaceHover: '#241A20',
    surfaceActive: '#2E2028',
    border: '#2B2027',
    borderStrong: '#3D2E37',
    fg: '#FBF3EC',
    fgSecondary: '#A89B91',
    fgDim: '#6B5E54',
    accent: '#F97316',
    chips: {
      person: '#E64980',
      project: '#6B4EE6',
      topic: '#F76707',
      decision: '#9C36B5',
    },
  },
  {
    name: 'Ember Light',
    appearance: 'light',
    bg: '#FDF8F4',
    surface: '#FFFFFF',
    surfaceHover: '#F5EDE6',
    surfaceActive: '#EFE3D8',
    border: '#EAE0D7',
    borderStrong: '#D9CABD',
    fg: '#2B1D16',
    fgSecondary: '#6E5D52',
    fgDim: '#9C8A7D',
    accent: '#E2620A',
    chips: {
      person: '#E64980',
      project: '#6B4EE6',
      topic: '#F76707',
      decision: '#9C36B5',
    },
  },
  {
    name: 'Catppuccin Latte',
    appearance: 'light',
    bg: '#EFF1F5',
    surface: '#FFFFFF',
    surfaceHover: '#E6E9EF',
    surfaceActive: '#DCE0E8',
    border: '#D5DAE5',
    borderStrong: '#BCC0CC',
    fg: '#4C4F69',
    fgSecondary: '#6C6F85',
    fgDim: '#8C8FA1',
    accent: '#1E66F5',
    chips: {
      person: '#EA76CB',
      project: '#8839EF',
      topic: '#FE640B',
      decision: '#7287FD',
    },
  },
  {
    name: 'Catppuccin Mocha',
    appearance: 'dark',
    bg: '#1E1E2E',
    surface: '#252538',
    surfaceHover: '#313244',
    surfaceActive: '#3B3D52',
    border: '#313244',
    borderStrong: '#45475A',
    fg: '#CDD6F4',
    fgSecondary: '#A6ADC8',
    fgDim: '#6C7086',
    accent: '#89B4FA',
    chips: {
      person: '#F5C2E7',
      project: '#CBA6F7',
      topic: '#FAB387',
      decision: '#B4BEFE',
    },
  },
  {
    name: 'Things Paper',
    appearance: 'light',
    bg: '#F8F9FB',
    surface: '#FFFFFF',
    surfaceHover: '#EEF1F6',
    surfaceActive: '#E3E8F0',
    border: '#E4E8EF',
    borderStrong: '#CFD6E2',
    fg: '#1F242D',
    fgSecondary: '#5B6472',
    fgDim: '#8E97A6',
    accent: '#2F7CF6',
    chips: {
      person: '#D94B7B',
      project: '#5E5CE6',
      topic: '#E67E22',
      decision: '#8E44AD',
    },
  },
  {
    name: 'Claude Warm',
    appearance: 'light',
    bg: '#F8F5F0',
    surface: '#FFFEFC',
    surfaceHover: '#EFEAE1',
    surfaceActive: '#E6DFD3',
    border: '#E5DDD1',
    borderStrong: '#D3C7B7',
    fg: '#2D2722',
    fgSecondary: '#6B6056',
    fgDim: '#9A8E82',
    accent: '#C96442',
    chips: {
      person: '#C85579',
      project: '#6D5BD0',
      topic: '#C96442',
      decision: '#8B5A9E',
    },
  },
  {
    name: 'Rosé Pine Dawn',
    appearance: 'light',
    bg: '#FAF4ED',
    surface: '#FFFDF9',
    surfaceHover: '#F2E9E1',
    surfaceActive: '#EAE0D6',
    border: '#E6DCD2',
    borderStrong: '#D2C5B8',
    fg: '#575279',
    fgSecondary: '#797593',
    fgDim: '#9893A5',
    accent: '#D7827E',
    chips: {
      person: '#B4637A',
      project: '#907AA9',
      topic: '#EA9D34',
      decision: '#286983',
    },
  },
  {
    name: 'Rosé Pine Moon',
    appearance: 'dark',
    bg: '#232136',
    surface: '#2A273F',
    surfaceHover: '#34304D',
    surfaceActive: '#3E395C',
    border: '#393552',
    borderStrong: '#4D476E',
    fg: '#E0DEF4',
    fgSecondary: '#908CAA',
    fgDim: '#6E6A86',
    accent: '#EA9A97',
    chips: {
      person: '#EB6F92',
      project: '#C4A7E7',
      topic: '#F6C177',
      decision: '#9CCFD8',
    },
  },
  {
    name: 'Washi Bengara',
    appearance: 'light',
    bg: '#FCFAF2',
    surface: '#FFFFFF',
    surfaceHover: '#F3EEE0',
    surfaceActive: '#EAE3D0',
    border: '#E6DFCE',
    borderStrong: '#D2C8B2',
    fg: '#2B2623',
    fgSecondary: '#6A6158',
    fgDim: '#9A9084',
    accent: '#9A5034',
    chips: {
      person: '#C46B7A',
      project: '#3B5B8A',
      topic: '#C86D3B',
      decision: '#5E7A52',
    },
  },
  {
    name: 'Kanagawa Wave',
    appearance: 'dark',
    bg: '#1F1F28',
    surface: '#2A2A37',
    surfaceHover: '#363646',
    surfaceActive: '#3E3E52',
    border: '#363646',
    borderStrong: '#54546D',
    fg: '#DCD7BA',
    fgSecondary: '#A6A69C',
    fgDim: '#727169',
    accent: '#E46876',
    chips: {
      person: '#D27E99',
      project: '#7E9CD8',
      topic: '#FFA066',
      decision: '#957FB8',
    },
  },
  {
    name: 'Kanagawa Lotus',
    appearance: 'light',
    bg: '#F2ECBC',
    surface: '#FBF7DC',
    surfaceHover: '#E7DFB0',
    surfaceActive: '#DDD4A0',
    border: '#DED5A4',
    borderStrong: '#C5BC8A',
    fg: '#43436C',
    fgSecondary: '#6F6F8C',
    fgDim: '#8A8980',
    accent: '#C84053',
    chips: {
      person: '#B35B79',
      project: '#4D699B',
      topic: '#CC6D00',
      decision: '#624C83',
    },
  },
  {
    name: 'Kyoto Matcha',
    appearance: 'light',
    bg: '#F7F5EE',
    surface: '#FFFFFF',
    surfaceHover: '#ECEAE0',
    surfaceActive: '#E2DFD2',
    border: '#E3DFD3',
    borderStrong: '#CCC7B8',
    fg: '#252A26',
    fgSecondary: '#5D665F',
    fgDim: '#8D958E',
    accent: '#4D734F',
    chips: {
      person: '#B56576',
      project: '#4B678A',
      topic: '#B86443',
      decision: '#6B7F59',
    },
  },
  {
    name: 'Linear Dark',
    appearance: 'dark',
    bg: '#101114',
    surface: '#17181D',
    surfaceHover: '#202229',
    surfaceActive: '#282B34',
    border: '#252730',
    borderStrong: '#383B48',
    fg: '#EDEEF0',
    fgSecondary: '#9CA0AC',
    fgDim: '#676B78',
    accent: '#5E6AD2',
    chips: {
      person: '#E06C9F',
      project: '#6E7BF2',
      topic: '#E5954A',
      decision: '#9B7BF2',
    },
  },
  {
    name: 'Tokyo Night',
    appearance: 'dark',
    bg: '#1A1B26',
    surface: '#24283B',
    surfaceHover: '#2D324A',
    surfaceActive: '#363C58',
    border: '#2F3549',
    borderStrong: '#414868',
    fg: '#C0CAF5',
    fgSecondary: '#9AA5CE',
    fgDim: '#565F89',
    accent: '#7AA2F7',
    chips: {
      person: '#F7768E',
      project: '#7AA2F7',
      topic: '#E0AF68',
      decision: '#BB9AF7',
    },
  },
  {
    name: 'Nord Soft',
    appearance: 'dark',
    bg: '#242933',
    surface: '#2E3440',
    surfaceHover: '#373E4D',
    surfaceActive: '#434C5E',
    border: '#3B4252',
    borderStrong: '#4C566A',
    fg: '#ECEFF4',
    fgSecondary: '#A8B3C5',
    fgDim: '#738096',
    accent: '#88C0D0',
    chips: {
      person: '#B48EAD',
      project: '#81A1C1',
      topic: '#D08770',
      decision: '#A3BE8C',
    },
  },
]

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

export const findPresetByName = (name: string): ThemeConfig | undefined =>
  THEME_PRESETS.find((preset) => preset.name === name)
