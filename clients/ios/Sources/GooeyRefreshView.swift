import SwiftUI
import UIKit

/// Vector-crisp sticky gooey teardrop pull-to-refresh (classic iOS rubber-band meniscus +
/// stretching cubic-Bézier neck that thins as you pull and detaches cleanly at threshold).
private struct StickyTeardropShape: Shape {
  var pull: CGFloat
  var threshold: CGFloat
  var headCenterY: CGFloat
  var headRadius: CGFloat
  var detached: Bool

  var animatableData: CGFloat {
    get { headCenterY }
    set { headCenterY = newValue }
  }

  func path(in rect: CGRect) -> Path {
    var path = Path()
    let midX = rect.midX

    if detached {
      path.addEllipse(
        in: CGRect(
          x: midX - headRadius,
          y: headCenterY - headRadius,
          width: headRadius * 2,
          height: headRadius * 2
        )
      )
      return path
    }

    guard pull > 2 else { return path }
    let progress = min(max(pull / threshold, 0), 1.0)

    let anchorHalfW: CGFloat = (28 + (1 - progress) * 22) * min(progress * 3.0, 1.0)
    let neckHalfW: CGFloat = max(2.2, headRadius * (0.82 - progress * 0.62))
    let neckY: CGFloat = headCenterY * 0.44

    path.move(to: CGPoint(x: midX - anchorHalfW, y: 0))
    path.addLine(to: CGPoint(x: midX + anchorHalfW, y: 0))

    path.addCurve(
      to: CGPoint(x: midX + neckHalfW, y: neckY),
      control1: CGPoint(x: midX + anchorHalfW * 0.42, y: 0),
      control2: CGPoint(x: midX + neckHalfW, y: neckY * 0.35)
    )
    path.addCurve(
      to: CGPoint(x: midX + headRadius, y: headCenterY),
      control1: CGPoint(x: midX + neckHalfW, y: neckY + (headCenterY - neckY) * 0.52),
      control2: CGPoint(x: midX + headRadius, y: headCenterY - headRadius * 0.55)
    )

    path.addArc(
      center: CGPoint(x: midX, y: headCenterY),
      radius: headRadius,
      startAngle: .degrees(0),
      endAngle: .degrees(180),
      clockwise: false
    )

    path.addCurve(
      to: CGPoint(x: midX - neckHalfW, y: neckY),
      control1: CGPoint(x: midX - headRadius, y: headCenterY - headRadius * 0.55),
      control2: CGPoint(x: midX - neckHalfW, y: neckY + (headCenterY - neckY) * 0.52)
    )
    path.addCurve(
      to: CGPoint(x: midX - anchorHalfW, y: 0),
      control1: CGPoint(x: midX - neckHalfW, y: neckY * 0.35),
      control2: CGPoint(x: midX - anchorHalfW * 0.42, y: 0)
    )
    path.closeSubpath()

    return path
  }
}

private enum RefreshPhase: Equatable {
  case idle
  case pulling
  case snapped
  case refreshing
  case settling
}

/// Razor-sharp Twin Mind split-orb mark (left hemisphere raised, right hemisphere lowered)
/// matching the Second Brain woodblock icon.
private struct TwinMindMark: View {
  let stagger: CGFloat // 0 = merged circle, 1 = full staggered Twin Mind
  let wavePhase: CGFloat // -1...1 opposing harmonic offset while refreshing

  var body: some View {
    Canvas { ctx, size in
      let cx = size.width / 2
      let cy = size.height / 2
      let r: CGFloat = min(size.width, size.height) * 0.34
      let gap: CGFloat = 1.4 * stagger
      let baseOffset: CGFloat = 2.6 * stagger
      let wave: CGFloat = 2.1 * wavePhase

      // Left D-hemisphere (raised)
      var left = Path()
      left.addArc(
        center: CGPoint(x: cx - gap / 2, y: cy - baseOffset + wave),
        radius: r,
        startAngle: .degrees(90),
        endAngle: .degrees(270),
        clockwise: false
      )
      left.closeSubpath()
      ctx.fill(left, with: .color(.white))

      // Right D-hemisphere (lowered)
      var right = Path()
      right.addArc(
        center: CGPoint(x: cx + gap / 2, y: cy + baseOffset - wave),
        radius: r,
        startAngle: .degrees(-90),
        endAngle: .degrees(90),
        clockwise: false
      )
      right.closeSubpath()
      ctx.fill(right, with: .color(.white))
    }
    .frame(width: 24, height: 24)
  }
}

/// Top-pinned sticky gooey pull-to-refresh ScrollView with a unified Twin Mind droplet across
/// pulling -> snapped -> refreshing so releasing smoothly glides to resting height with zero jump.
struct GooeyRefreshScrollView<Content: View>: View {
  let accent: Color
  let isRefreshing: Bool
  let onRefresh: () async -> Void
  @ViewBuilder let content: () -> Content

  private let threshold: CGFloat = 86
  private let restHeight: CGFloat = 56
  private let restCenterY: CGFloat = 28
  private let snappedRadius: CGFloat = 16

  @State private var pullDistance: CGFloat = 0
  @State private var phase: RefreshPhase = .idle
  @State private var pulseActive = false

  private var isVisible: Bool {
    phase == .refreshing || ((phase == .pulling || phase == .snapped) && pullDistance > 3)
  }

  private var progress: CGFloat {
    min(max(pullDistance / threshold, 0), 1.0)
  }

  private var currentRadius: CGFloat {
    (phase == .snapped || phase == .refreshing) ? snappedRadius : (11 + progress * 5)
  }

  private var currentCenterY: CGFloat {
    switch phase {
    case .refreshing:
      restCenterY
    case .snapped:
      max(restCenterY, min(pullDistance * 0.46, 46))
    default:
      min(max(currentRadius + 2, pullDistance * 0.46), 46)
    }
  }

  var body: some View {
    ZStack(alignment: .top) {
      ScrollView {
        VStack(spacing: 0) {
          if phase == .refreshing {
            Color.clear
              .frame(height: restHeight)
              .transition(.opacity)
          }
          content()
        }
      }
      .onScrollGeometryChange(for: CGFloat.self) { geo in
        max(0, -(geo.contentOffset.y + geo.contentInsets.top))
      } action: { _, newPull in
        pullDistance = newPull
        switch phase {
        case .idle:
          if newPull > 3 && !isRefreshing {
            phase = .pulling
          }
        case .pulling:
          if newPull >= threshold {
            phase = .snapped
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
          } else if newPull <= 1 {
            phase = .idle
          }
        case .snapped, .refreshing:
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

      // Single continuous droplet across pulling -> snapped -> refreshing (zero branch-swap jump)
      if isVisible {
        let detached = phase == .snapped || phase == .refreshing
        let markOpacity: Double = detached ? 1.0 : Double(max(0, (progress - 0.22) / 0.78))
        let stagger: CGFloat = detached ? 1.0 : min(max((progress - 0.2) / 0.8, 0), 1)
        let wave: CGFloat = phase == .refreshing ? (pulseActive ? 1.0 : -1.0) : 0

        ZStack(alignment: .top) {
          StickyTeardropShape(
            pull: pullDistance,
            threshold: threshold,
            headCenterY: currentCenterY,
            headRadius: currentRadius,
            detached: detached
          )
          .fill(accent)
          .shadow(color: accent.opacity(0.22), radius: 6, y: 2)

          TwinMindMark(stagger: stagger, wavePhase: wave)
            .opacity(markOpacity)
            .offset(y: currentCenterY - 12)
        }
        .frame(maxWidth: .infinity)
        .frame(height: max(pullDistance, restHeight + 24))
        .clipped()
        .allowsHitTesting(false)
        .transition(.opacity)
      }
    }
    .animation(.spring(response: 0.30, dampingFraction: 0.84), value: phase)
  }

  private func triggerRefresh() {
    guard phase != .refreshing else { return }
    pulseActive = false
    withAnimation(.spring(response: 0.30, dampingFraction: 0.84)) {
      phase = .refreshing
    }
    withAnimation(.easeInOut(duration: 0.55).repeatForever(autoreverses: true)) {
      pulseActive = true
    }
    Task {
      let start = Date()
      await onRefresh()
      let elapsed = Date().timeIntervalSince(start)
      if elapsed < 0.5 {
        try? await Task.sleep(nanoseconds: UInt64((0.5 - elapsed) * 1_000_000_000))
      }
      await MainActor.run {
        pulseActive = false
        withAnimation(.spring(response: 0.28, dampingFraction: 0.86)) {
          phase = pullDistance <= 1 ? .idle : .settling
        }
      }
    }
  }
}
