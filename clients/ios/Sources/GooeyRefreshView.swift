import SwiftUI
import UIKit

/// Crisp Twin Mind split-orb refresh mark: two D-hemispheres start staggered & separated
/// (`11 pt` vertical, `10 pt` horizontal), close together along a `1.6×` ease-in curve into a
/// unified circle at threshold, and reveal a clockwise circular refresh arrow while syncing.
private struct TwinMindRefreshOrb: View {
  let closeProgress: CGFloat // 0 = separated Twin Mind, 1 = closed unified orb
  let closed: Bool
  let orbColor: Color
  let arrowReveal: Double
  let spinDegrees: Double
  let popScale: CGFloat

  private let radius: CGFloat = 13.5
  private let maxStagger: CGFloat = 11.0
  private let maxGap: CGFloat = 10.0

  var body: some View {
    let remaining = closed ? 0 : (1 - closeProgress)
    // Subpixel overlap (-0.35) when closed prevents any hairline seam between hemispheres
    let halfGap: CGFloat = closed ? -0.35 : (maxGap * 0.5) * remaining - 0.35 * closeProgress
    let halfStagger: CGFloat = closed ? 0 : (maxStagger * 0.5) * remaining
    let orbScale: CGFloat = (0.82 + 0.18 * (closed ? 1 : closeProgress)) * popScale

    ZStack {
      Canvas { ctx, size in
        let cx = size.width / 2
        let cy = size.height / 2

        var left = Path()
        left.addArc(
          center: CGPoint(x: cx - halfGap, y: cy - halfStagger),
          radius: radius,
          startAngle: .degrees(90),
          endAngle: .degrees(270),
          clockwise: false
        )
        left.closeSubpath()
        ctx.fill(left, with: .color(orbColor))

        var right = Path()
        right.addArc(
          center: CGPoint(x: cx + halfGap, y: cy + halfStagger),
          radius: radius,
          startAngle: .degrees(-90),
          endAngle: .degrees(90),
          clockwise: false
        )
        right.closeSubpath()
        ctx.fill(right, with: .color(orbColor))
      }
      .frame(width: 64, height: 64)
      .scaleEffect(orbScale)

      // Clockwise 270° circular arrow ending at 3 o'clock with tangential chevron tip
      Canvas { ctx, size in
        let cx = size.width / 2
        let cy = size.height / 2
        let r: CGFloat = 6.2

        var arc = Path()
        arc.addArc(
          center: CGPoint(x: cx, y: cy),
          radius: r,
          startAngle: .degrees(90),
          endAngle: .degrees(360),
          clockwise: false
        )

        var chevron = Path()
        chevron.move(to: CGPoint(x: cx + 3.9, y: cy - 1.5))
        chevron.addLine(to: CGPoint(x: cx + 6.2, y: cy + 1.1))
        chevron.addLine(to: CGPoint(x: cx + 8.5, y: cy - 1.5))

        let stroke = StrokeStyle(lineWidth: 2.0, lineCap: .round, lineJoin: .round)
        ctx.stroke(arc, with: .color(.white), style: stroke)
        ctx.stroke(chevron, with: .color(.white), style: stroke)
      }
      .frame(width: 32, height: 32)
      .rotationEffect(.degrees(spinDegrees))
      .scaleEffect(0.65 + 0.35 * arrowReveal)
      .opacity(arrowReveal)
    }
    .frame(width: 64, height: 64)
  }
}

private enum RefreshPhase: Equatable {
  case idle
  case pulling
  case snapped
  case refreshing
  case settling
}

/// Top-pinned Twin Mind split-orb pull-to-refresh ScrollView.
/// Renders the orb behind the scrolling list and clipped beneath the navigation bar.
struct GooeyRefreshScrollView<Content: View>: View {
  let accent: Color
  let bg: Color
  let isRefreshing: Bool
  let onRefresh: () async -> Void
  @ViewBuilder let content: () -> Content

  private let revealStart: CGFloat = 24
  private let threshold: CGFloat = 118
  private let restHeight: CGFloat = 64
  private let closeDeadband: CGFloat = 0.30
  private let easePower: Double = 1.6

  @State private var pullDistance: CGFloat = 0
  @State private var phase: RefreshPhase = .idle
  @State private var spinDegrees: Double = -35
  @State private var snapPop: CGFloat = 1.0

  private var isVisible: Bool {
    phase == .refreshing || ((phase == .pulling || phase == .snapped) && pullDistance > revealStart)
  }

  private var rawProgress: CGFloat {
    let span = max(1, threshold - revealStart)
    return min(max((pullDistance - revealStart) / span, 0), 1.0)
  }

  private var closeProgress: CGFloat {
    let normalized = min(max((rawProgress - closeDeadband) / (1 - closeDeadband), 0), 1)
    return CGFloat(pow(Double(normalized), easePower))
  }

  private var orbOpacity: Double {
    if phase == .refreshing { return 1.0 }
    return Double(min(max((pullDistance - revealStart) / 32, 0), 1))
  }

  var body: some View {
    ZStack(alignment: .top) {
      // Layer 0 (behind list & clipped beneath header bar)
      if isVisible {
        let closed = phase == .snapped || phase == .refreshing
        let zoneHeight = phase == .refreshing ? restHeight : max(restHeight, pullDistance)

        TwinMindRefreshOrb(
          closeProgress: closeProgress,
          closed: closed,
          orbColor: accent,
          arrowReveal: closed ? 1.0 : 0.0,
          spinDegrees: phase == .refreshing ? spinDegrees : -35,
          popScale: snapPop
        )
        .opacity(orbOpacity)
        .frame(maxWidth: .infinity)
        .frame(height: zoneHeight)
        .offset(y: phase == .refreshing ? 0 : min(0, pullDistance - restHeight) * 0.5)
        .allowsHitTesting(false)
        .animation(.easeOut(duration: 0.16), value: closed)
      }

      // Layer 1 (list glides cleanly over the orb, revealing it from behind only on pull-down)
      ScrollView {
        VStack(spacing: 0) {
          if phase == .refreshing {
            Color.clear
              .frame(height: restHeight)
              .transition(.opacity)
          }
          content()
            .frame(maxWidth: .infinity)
            .background(bg)
        }
      }
      .onScrollGeometryChange(for: CGFloat.self) { geo in
        max(0, -(geo.contentOffset.y + geo.contentInsets.top))
      } action: { _, newPull in
        pullDistance = newPull
        switch phase {
        case .idle:
          if newPull > revealStart && !isRefreshing {
            phase = .pulling
          }
        case .pulling:
          if newPull >= threshold {
            phase = .snapped
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            triggerPop()
          } else if newPull <= 1 {
            phase = .idle
          }
        case .snapped:
          if newPull < threshold * 0.85 {
            phase = newPull <= 1 ? .idle : .pulling
          }
        case .refreshing:
          break
        case .settling:
          if newPull <= 1 {
            phase = .idle
          }
        }
      }
      .onScrollPhaseChange { _, scrollPhase in
        if (scrollPhase == .decelerating || scrollPhase == .idle) && phase == .snapped {
          triggerRefresh()
        }
      }
    }
    .clipped()
    .animation(.spring(response: 0.30, dampingFraction: 0.84), value: phase)
  }

  private func triggerPop() {
    withAnimation(.spring(response: 0.18, dampingFraction: 0.55)) {
      snapPop = 1.10
    }
    Task { @MainActor in
      try? await Task.sleep(nanoseconds: 140_000_000)
      withAnimation(.spring(response: 0.24, dampingFraction: 0.78)) {
        snapPop = 1.0
      }
    }
  }

  private func triggerRefresh() {
    guard phase != .refreshing else { return }
    spinDegrees = -35
    withAnimation(.spring(response: 0.30, dampingFraction: 0.84)) {
      phase = .refreshing
    }
    withAnimation(.linear(duration: 1.05).repeatForever(autoreverses: false)) {
      spinDegrees = 325
    }
    Task {
      let start = Date()
      await onRefresh()
      let elapsed = Date().timeIntervalSince(start)
      if elapsed < 0.55 {
        try? await Task.sleep(nanoseconds: UInt64((0.55 - elapsed) * 1_000_000_000))
      }
      await MainActor.run {
        withAnimation(.spring(response: 0.28, dampingFraction: 0.86)) {
          phase = pullDistance <= 1 ? .idle : .settling
        }
        spinDegrees = -35
      }
    }
  }
}
