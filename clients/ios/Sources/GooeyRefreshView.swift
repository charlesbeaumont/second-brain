import SwiftUI
import UIKit

/// Vector-crisp sticky gooey teardrop pull-to-refresh (classic iOS rubber-band meniscus +
/// stretching cubic-Bézier neck that thins as you pull and snaps cleanly at threshold).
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

    let headRadius: CGFloat = 11 + progress * 5.5
    let headCenterY: CGFloat = min(max(headRadius + 2, pull * 0.58), threshold * 0.72)

    if snapped {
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

/// Top-pinned sticky gooey pull-to-refresh ScrollView backed by an explicit state machine
/// (idle -> pulling -> snapped -> refreshing -> settling -> idle) so the gooey neck never flashes back.
struct GooeyRefreshScrollView<Content: View>: View {
  let accent: Color
  let isRefreshing: Bool
  let onRefresh: () async -> Void
  @ViewBuilder let content: () -> Content

  private let threshold: CGFloat = 88
  @State private var pullDistance: CGFloat = 0
  @State private var phase: RefreshPhase = .idle
  @State private var spinAngle: Double = 0

  private var showSpacer: Bool {
    phase == .refreshing
  }

  var body: some View {
    ZStack(alignment: .top) {
      ScrollView {
        VStack(spacing: 0) {
          if showSpacer {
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
        case .snapped:
          // Never drop back to .pulling once snapped; release triggers .refreshing
          break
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

      if phase == .refreshing {
        refreshingDroplet
          .frame(height: 54)
          .transition(.scale(scale: 0.78).combined(with: .opacity))
          .allowsHitTesting(false)
      } else if (phase == .pulling || phase == .snapped) && pullDistance > 3 {
        let progress = min(pullDistance / threshold, 1.0)
        let headRadius: CGFloat = 11 + progress * 5.5
        let headY: CGFloat = min(max(headRadius + 2, pullDistance * 0.58), threshold * 0.72)

        ZStack(alignment: .top) {
          StickyTeardropShape(
            pull: pullDistance,
            threshold: threshold,
            snapped: phase == .snapped
          )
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
    .animation(.spring(response: 0.28, dampingFraction: 0.82), value: showSpacer)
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
    guard phase != .refreshing else { return }
    withAnimation(.spring(response: 0.28, dampingFraction: 0.78)) {
      phase = .refreshing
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
          phase = pullDistance <= 1 ? .idle : .settling
        }
      }
    }
  }
}
