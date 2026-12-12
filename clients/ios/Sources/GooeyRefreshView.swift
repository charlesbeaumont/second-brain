import SwiftUI
import UIKit

/// Vector-crisp sticky gooey teardrop pull-to-refresh (classic iOS rubber-band meniscus +
/// stretching cubic-Bézier neck that thins like honey as you pull and snaps cleanly at threshold).
private struct StickyTeardropShape: Shape {
  var pull: CGFloat
  var threshold: CGFloat
  var snapped: Bool

  var animatableData: CGFloat {
    get { pull }
    set { pull = newValue }
  }

  func path(in rect: CGRect) -> Path {
    var path = Path()
    guard pull > 2 else { return path }

    let progress = min(max(pull / threshold, 0), 1.0)
    let midX = rect.midX

    // Head droplet descends smoothly with finger pull
    let headRadius: CGFloat = 11 + progress * 5.5
    let headCenterY: CGFloat = min(max(headRadius + 2, pull * 0.58), threshold * 0.72)

    if snapped {
      // Detached crisp droplet once snapped off the ceiling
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

    // Ceiling meniscus clings to y = 0 and narrows into a sticky neck as you pull further
    let anchorHalfW: CGFloat = (28 + (1 - progress) * 22) * min(progress * 3.0, 1.0)
    let neckHalfW: CGFloat = max(2.2, headRadius * (0.82 - progress * 0.62))
    let neckY: CGFloat = headCenterY * 0.44

    // Start top-left along ceiling
    path.move(to: CGPoint(x: midX - anchorHalfW, y: 0))
    // Top ceiling edge right
    path.addLine(to: CGPoint(x: midX + anchorHalfW, y: 0))

    // Right sticky meniscus curving inward to the thin waist, then out onto the right side of the droplet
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

    // Bottom semicircle of the pulled liquid droplet
    path.addArc(
      center: CGPoint(x: midX, y: headCenterY),
      radius: headRadius,
      startAngle: .degrees(0),
      endAngle: .degrees(180),
      clockwise: false
    )

    // Left side curving back up through the sticky waist to the top-left ceiling anchor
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

/// Top-pinned sticky gooey pull-to-refresh ScrollView with zero layout-jitter feedback loop.
struct GooeyRefreshScrollView<Content: View>: View {
  let accent: Color
  let isRefreshing: Bool
  let onRefresh: () async -> Void
  @ViewBuilder let content: () -> Content

  private let threshold: CGFloat = 88
  @State private var pullDistance: CGFloat = 0
  @State private var armed = false
  @State private var localRefreshing = false
  @State private var spinAngle: Double = 0

  private var showingLoader: Bool {
    localRefreshing || isRefreshing
  }

  var body: some View {
    ZStack(alignment: .top) {
      ScrollView {
        VStack(spacing: 0) {
          if showingLoader {
            Color.clear
              .frame(height: 54)
              .transition(.opacity)
          }
          content()
        }
      }
      .onScrollGeometryChange(for: CGFloat.self) { geo in
        max(0, -(geo.contentOffset.y + geo.contentInsets.top))
      } action: { _, newPull in
        pullDistance = newPull
        if !showingLoader {
          if newPull >= threshold && !armed {
            armed = true
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
          }
        }
      }
      .onScrollPhaseChange { _, newPhase in
        if (newPhase == .decelerating || newPhase == .idle) && armed && !showingLoader {
          armed = false
          triggerRefresh()
        }
      }

      // Overlay sits outside ScrollView layout so pulling never causes scroll jitter
      if showingLoader {
        refreshingDroplet
          .frame(height: 54)
          .transition(.scale(scale: 0.7).combined(with: .opacity))
          .allowsHitTesting(false)
      } else if pullDistance > 3 {
        let progress = min(pullDistance / threshold, 1.0)
        let headRadius: CGFloat = 11 + progress * 5.5
        let headY: CGFloat = min(max(headRadius + 2, pullDistance * 0.58), threshold * 0.72)

        ZStack(alignment: .top) {
          StickyTeardropShape(pull: pullDistance, threshold: threshold, snapped: armed)
            .fill(accent)
            .shadow(color: accent.opacity(0.22), radius: 6, y: 3)

          if progress > 0.25 {
            Image(systemName: "arrow.clockwise")
              .font(.system(size: 11 + progress * 2, weight: .bold))
              .foregroundStyle(.white)
              .rotationEffect(.degrees(Double(progress) * 260))
              .opacity(Double((progress - 0.25) / 0.75))
              .offset(y: headY - 7)
          }
        }
        .frame(maxWidth: .infinity)
        .frame(height: max(pullDistance, 96))
        .clipped()
        .allowsHitTesting(false)
      }
    }
    .animation(.spring(response: 0.3, dampingFraction: 0.8), value: showingLoader)
  }

  private var refreshingDroplet: some View {
    ZStack {
      Circle()
        .fill(accent)
        .frame(width: 32, height: 32)
        .shadow(color: accent.opacity(0.25), radius: 6, y: 2)
      Image(systemName: "arrow.clockwise")
        .font(.system(size: 13, weight: .bold))
        .foregroundStyle(.white)
        .rotationEffect(.degrees(spinAngle))
        .onAppear {
          spinAngle = 0
          withAnimation(.linear(duration: 0.85).repeatForever(autoreverses: false)) {
            spinAngle = 360
          }
        }
    }
  }

  private func triggerRefresh() {
    guard !localRefreshing else { return }
    withAnimation(.spring(response: 0.3, dampingFraction: 0.76)) {
      localRefreshing = true
    }
    Task {
      let start = Date()
      await onRefresh()
      let elapsed = Date().timeIntervalSince(start)
      if elapsed < 0.5 {
        try? await Task.sleep(nanoseconds: UInt64((0.5 - elapsed) * 1_000_000_000))
      }
      await MainActor.run {
        withAnimation(.spring(response: 0.28, dampingFraction: 0.86)) {
          localRefreshing = false
        }
      }
    }
  }
}
