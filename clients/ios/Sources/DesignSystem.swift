import SwiftUI

/// Minimal shared spacing, radius, control-size, and typography tokens for iOS.
/// Mirrors `apps/web/tokens.css` (4pt spacing grid, 5 typographic roles, 3 radii).
enum DS {
  enum Space {
    static let xs: CGFloat = 4
    static let sm: CGFloat = 8
    static let md: CGFloat = 12
    static let lg: CGFloat = 16
    static let xl: CGFloat = 20
  }

  enum Radius {
    static let sm: CGFloat = 8
    static let md: CGFloat = 10
    static let lg: CGFloat = 16
  }

  enum Control {
    static let iconButton: CGFloat = 38
    static let searchHeight: CGFloat = 40
    static let fab: CGFloat = 52
  }

  enum Font {
    static let section: SwiftUI.Font = .system(size: 11, weight: .semibold)
    static let meta: SwiftUI.Font = .system(size: 11)
    static let chip: SwiftUI.Font = .system(size: 11, weight: .medium)
    static let control: SwiftUI.Font = .system(size: 13, weight: .medium)
    static let controlActive: SwiftUI.Font = .system(size: 13, weight: .semibold)
    static let input: SwiftUI.Font = .system(size: 14)
    static let body: SwiftUI.Font = .system(size: 15)
    static let title: SwiftUI.Font = .system(size: 15, weight: .semibold)
  }
}
