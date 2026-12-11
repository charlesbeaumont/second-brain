import SwiftUI
import UIKit

struct BrainTheme: Identifiable, Hashable, Sendable {
  let name: String
  let isDark: Bool
  let bgHex: UInt32
  let surfaceHex: UInt32
  let hoverHex: UInt32
  let borderHex: UInt32
  let fgHex: UInt32
  let fgSecondaryHex: UInt32
  let fgDimHex: UInt32
  let accentHex: UInt32
  let personHex: UInt32
  let projectHex: UInt32
  let topicHex: UInt32
  let decisionHex: UInt32

  var id: String { name }

  var bg: Color { Color(hex: bgHex) }
  var surface: Color { Color(hex: surfaceHex) }
  var hover: Color { Color(hex: hoverHex) }
  var border: Color { Color(hex: borderHex) }
  var fg: Color { Color(hex: fgHex) }
  var fgSecondary: Color { Color(hex: fgSecondaryHex) }
  var fgDim: Color { Color(hex: fgDimHex) }
  var accent: Color { Color(hex: accentHex) }

  func chipColors(for type: EntityType) -> (bg: Color, fg: Color) {
    let hue: UInt32 = switch type {
    case .person: personHex
    case .project: projectHex
    case .topic: topicHex
    }
    return deriveChip(hue)
  }

  var decisionChip: (bg: Color, fg: Color) { deriveChip(decisionHex) }

  private func deriveChip(_ hue: UInt32) -> (bg: Color, fg: Color) {
    (
      bg: Color.mix(hue, toward: bgHex, fraction: isDark ? 0.72 : 0.85),
      fg: Color.mix(hue, toward: fgHex, fraction: isDark ? 0.35 : 0.25)
    )
  }

  static let emberLight = BrainTheme(
    name: "Ember Light", isDark: false,
    bgHex: 0xFDF8F4, surfaceHex: 0xFFFFFF, hoverHex: 0xF5EDE6, borderHex: 0xEAE0D7,
    fgHex: 0x2B1D16, fgSecondaryHex: 0x6E5D52, fgDimHex: 0x9C8A7D, accentHex: 0xE2620A,
    personHex: 0xE64980, projectHex: 0x6B4EE6, topicHex: 0xF76707, decisionHex: 0x9C36B5
  )

  static let emberDark = BrainTheme(
    name: "Ember Dark", isDark: true,
    bgHex: 0x120C10, surfaceHex: 0x1B1318, hoverHex: 0x241A20, borderHex: 0x2B2027,
    fgHex: 0xFBF3EC, fgSecondaryHex: 0xA89B91, fgDimHex: 0x6B5E54, accentHex: 0xF97316,
    personHex: 0xE64980, projectHex: 0x6B4EE6, topicHex: 0xF76707, decisionHex: 0x9C36B5
  )

  static let catppuccinLatte = BrainTheme(
    name: "Catppuccin Latte", isDark: false,
    bgHex: 0xEFF1F5, surfaceHex: 0xFFFFFF, hoverHex: 0xE6E9EF, borderHex: 0xD5DAE5,
    fgHex: 0x4C4F69, fgSecondaryHex: 0x6C6F85, fgDimHex: 0x8C8FA1, accentHex: 0x1E66F5,
    personHex: 0xEA76CB, projectHex: 0x8839EF, topicHex: 0xFE640B, decisionHex: 0x7287FD
  )

  static let catppuccinMocha = BrainTheme(
    name: "Catppuccin Mocha", isDark: true,
    bgHex: 0x1E1E2E, surfaceHex: 0x252538, hoverHex: 0x313244, borderHex: 0x313244,
    fgHex: 0xCDD6F4, fgSecondaryHex: 0xA6ADC8, fgDimHex: 0x6C7086, accentHex: 0x89B4FA,
    personHex: 0xF5C2E7, projectHex: 0xCBA6F7, topicHex: 0xFAB387, decisionHex: 0xB4BEFE
  )

  static let claudeWarm = BrainTheme(
    name: "Claude Warm", isDark: false,
    bgHex: 0xF8F5F0, surfaceHex: 0xFFFEFC, hoverHex: 0xEFEAE1, borderHex: 0xE5DDD1,
    fgHex: 0x2D2722, fgSecondaryHex: 0x6B6056, fgDimHex: 0x9A8E82, accentHex: 0xC96442,
    personHex: 0xC85579, projectHex: 0x6D5BD0, topicHex: 0xC96442, decisionHex: 0x8B5A9E
  )

  static let thingsPaper = BrainTheme(
    name: "Things Paper", isDark: false,
    bgHex: 0xF8F9FB, surfaceHex: 0xFFFFFF, hoverHex: 0xEEF1F6, borderHex: 0xE4E8EF,
    fgHex: 0x1F242D, fgSecondaryHex: 0x5B6472, fgDimHex: 0x8E97A6, accentHex: 0x2F7CF6,
    personHex: 0xD94B7B, projectHex: 0x5E5CE6, topicHex: 0xE67E22, decisionHex: 0x8E44AD
  )

  static let washiBengara = BrainTheme(
    name: "Washi Bengara", isDark: false,
    bgHex: 0xFCFAF2, surfaceHex: 0xFFFFFF, hoverHex: 0xF3EEE0, borderHex: 0xE6DFCE,
    fgHex: 0x2B2623, fgSecondaryHex: 0x6A6158, fgDimHex: 0x9A9084, accentHex: 0x9A5034,
    personHex: 0xC46B7A, projectHex: 0x3B5B8A, topicHex: 0xC86D3B, decisionHex: 0x5E7A52
  )

  static let kanagawaWave = BrainTheme(
    name: "Kanagawa Wave", isDark: true,
    bgHex: 0x1F1F28, surfaceHex: 0x2A2A37, hoverHex: 0x363646, borderHex: 0x363646,
    fgHex: 0xDCD7BA, fgSecondaryHex: 0xA6A69C, fgDimHex: 0x727169, accentHex: 0xE46876,
    personHex: 0xD27E99, projectHex: 0x7E9CD8, topicHex: 0xFFA066, decisionHex: 0x957FB8
  )

  static let kanagawaLotus = BrainTheme(
    name: "Kanagawa Lotus", isDark: false,
    bgHex: 0xF2ECBC, surfaceHex: 0xFBF7DC, hoverHex: 0xE7DFB0, borderHex: 0xDED5A4,
    fgHex: 0x43436C, fgSecondaryHex: 0x6F6F8C, fgDimHex: 0x8A8980, accentHex: 0xC84053,
    personHex: 0xB35B79, projectHex: 0x4D699B, topicHex: 0xCC6D00, decisionHex: 0x624C83
  )

  static let kyotoMatcha = BrainTheme(
    name: "Kyoto Matcha", isDark: false,
    bgHex: 0xF7F5EE, surfaceHex: 0xFFFFFF, hoverHex: 0xECEAE0, borderHex: 0xE3DFD3,
    fgHex: 0x252A26, fgSecondaryHex: 0x5D665F, fgDimHex: 0x8D958E, accentHex: 0x4D734F,
    personHex: 0xB56576, projectHex: 0x4B678A, topicHex: 0xB86443, decisionHex: 0x6B7F59
  )

  static let linearDark = BrainTheme(
    name: "Linear Dark", isDark: true,
    bgHex: 0x101114, surfaceHex: 0x17181D, hoverHex: 0x202229, borderHex: 0x252730,
    fgHex: 0xEDEEF0, fgSecondaryHex: 0x9CA0AC, fgDimHex: 0x676B78, accentHex: 0x5E6AD2,
    personHex: 0xE06C9F, projectHex: 0x6E7BF2, topicHex: 0xE5954A, decisionHex: 0x9B7BF2
  )

  static let tokyoNight = BrainTheme(
    name: "Tokyo Night", isDark: true,
    bgHex: 0x1A1B26, surfaceHex: 0x24283B, hoverHex: 0x2D324A, borderHex: 0x2F3549,
    fgHex: 0xC0CAF5, fgSecondaryHex: 0x9AA5CE, fgDimHex: 0x565F89, accentHex: 0x7AA2F7,
    personHex: 0xF7768E, projectHex: 0x7AA2F7, topicHex: 0xE0AF68, decisionHex: 0xBB9AF7
  )

  static let rosePineDawn = BrainTheme(
    name: "Rosé Pine Dawn", isDark: false,
    bgHex: 0xFAF4ED, surfaceHex: 0xFFFDF9, hoverHex: 0xF2E9E1, borderHex: 0xE6DCD2,
    fgHex: 0x575279, fgSecondaryHex: 0x797593, fgDimHex: 0x9893A5, accentHex: 0xD7827E,
    personHex: 0xB4637A, projectHex: 0x907AA9, topicHex: 0xEA9D34, decisionHex: 0x286983
  )

  static let rosePineMoon = BrainTheme(
    name: "Rosé Pine Moon", isDark: true,
    bgHex: 0x232136, surfaceHex: 0x2A273F, hoverHex: 0x34304D, borderHex: 0x393552,
    fgHex: 0xE0DEF4, fgSecondaryHex: 0x908CAA, fgDimHex: 0x6E6A86, accentHex: 0xEA9A97,
    personHex: 0xEB6F92, projectHex: 0xC4A7E7, topicHex: 0xF6C177, decisionHex: 0x9CCFD8
  )

  static let nordSoft = BrainTheme(
    name: "Nord Soft", isDark: true,
    bgHex: 0x242933, surfaceHex: 0x2E3440, hoverHex: 0x373E4D, borderHex: 0x3B4252,
    fgHex: 0xECEFF4, fgSecondaryHex: 0xA8B3C5, fgDimHex: 0x738096, accentHex: 0x88C0D0,
    personHex: 0xB48EAD, projectHex: 0x81A1C1, topicHex: 0xD08770, decisionHex: 0xA3BE8C
  )

  static let presets: [BrainTheme] = [
    .washiBengara, .kyotoMatcha, .kanagawaWave, .kanagawaLotus,
    .emberLight, .emberDark, .linearDark, .tokyoNight,
    .catppuccinLatte, .catppuccinMocha, .claudeWarm, .thingsPaper,
    .rosePineDawn, .rosePineMoon, .nordSoft,
  ]

  static func resolved(name: String, colorScheme: ColorScheme) -> BrainTheme {
    if name == "System" {
      return colorScheme == .dark ? .emberDark : .emberLight
    }
    return presets.first { $0.name == name } ?? (colorScheme == .dark ? .emberDark : .emberLight)
  }
}

extension Color {
  init(hex: UInt32) {
    self.init(
      .sRGB,
      red: Double((hex >> 16) & 0xFF) / 255,
      green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255
    )
  }

  static func mix(_ a: UInt32, toward b: UInt32, fraction t: Double) -> Color {
    let r1 = Double((a >> 16) & 0xFF), g1 = Double((a >> 8) & 0xFF), b1 = Double(a & 0xFF)
    let r2 = Double((b >> 16) & 0xFF), g2 = Double((b >> 8) & 0xFF), b2 = Double(b & 0xFF)
    return Color(
      .sRGB,
      red: (r1 + (r2 - r1) * t) / 255,
      green: (g1 + (g2 - g1) * t) / 255,
      blue: (b1 + (b2 - b1) * t) / 255
    )
  }
}
