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

  static let presets: [BrainTheme] = [
    .emberLight, .emberDark, .catppuccinLatte, .catppuccinMocha, .claudeWarm, .thingsPaper,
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
