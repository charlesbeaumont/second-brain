import SwiftUI
import UIKit

/// Metal-accelerated liquid metaball pull-to-refresh indicator using SwiftUI Canvas
/// blur + alphaThreshold (stretches a sticky gooey bridge from the top bar as you pull,
/// snaps with a haptic at threshold, and pulses liquid droplets while syncing).
struct GooeyRefreshIndicator: View {
  let pullDistance: CGFloat
  let threshold: CGFloat
  let isRefreshing: Bool
  let accent: Color

  private var progress: CGFloat {
    min(max(pullDistance / threshold, 0), 1.35)
  }

  var body: some View {
    TimelineView(.animation(minimumInterval: 1.0 / 60.0, paused: !isRefreshing)) { timeline in
      let t = timeline.date.timeIntervalSinceReferenceDate
      Canvas { context, size in
        let midX = size.width / 2
        context.addFilter(.alphaThreshold(min: 0.5, color: accent))
        context.addFilter(.blur(radius: 9))

        context.drawLayer { layer in
          if isRefreshing {
            // Orbiting sticky droplets while syncing
            let spread = 11.0 + sin(t * 5.2) * 5.0
            let phase = t * 3.4
            let dx = cos(phase) * spread
            let dy = sin(phase) * 3.5
            let centerY = size.height / 2

            let mainR: CGFloat = 10.5
            let orbR: CGFloat = 7.5
            layer.fill(
              Path(ellipseIn: CGRect(x: midX - mainR, y: centerY - mainR, width: mainR * 2, height: mainR * 2)),
              with: .color(.white)
            )
            layer.fill(
              Path(ellipseIn: CGRect(x: midX + dx - orbR, y: centerY + dy - orbR, width: orbR * 2, height: orbR * 2)),
              with: .color(.white)
            )
            layer.fill(
              Path(ellipseIn: CGRect(x: midX - dx - orbR, y: centerY - dy - orbR, width: orbR * 2, height: orbR * 2)),
              with: .color(.white)
            )
          } else if progress > 0.04 {
            // Anchor ceiling bead + stretching pull droplet that snaps cleanly at threshold
            let clamped = min(progress, 1.0)
            let snapped = progress >= 1.0
            let anchorR: CGFloat = snapped ? max(0, 12 - (progress - 1.0) * 34) : (10 + (1 - clamped) * 4)
            let dropR: CGFloat = 7.5 + clamped * 6.5
            let dropY: CGFloat = 10 + min(pullDistance * 0.54, 48)

            // Anchor droplet tucked at the top edge
            if anchorR > 1 {
              layer.fill(
                Path(ellipseIn: CGRect(x: midX - anchorR, y: -anchorR * 0.35, width: anchorR * 2, height: anchorR * 2)),
                with: .color(.white)
              )
            }

            // Gooey stretching neck bead between anchor and pulled droplet
            if !snapped && clamped > 0.15 {
              let neckR = max(4.5, (1.0 - clamped * 0.55) * 9.5)
              let neckY = dropY * 0.48
              layer.fill(
                Path(ellipseIn: CGRect(x: midX - neckR, y: neckY - neckR, width: neckR * 2, height: neckR * 2)),
                with: .color(.white)
              )
            }

            // Main pulled liquid ball
            layer.fill(
              Path(ellipseIn: CGRect(x: midX - dropR, y: dropY - dropR, width: dropR * 2, height: dropR * 2)),
              with: .color(.white)
            )
          }
        }
      }
      .frame(height: isRefreshing ? 54 : min(max(pullDistance, 0), 76))
      .clipped()
    }
    .allowsHitTesting(false)
  }
}

/// ScrollView with a custom gooey metaball pull-to-refresh header driven by iOS 18's
/// native `onScrollGeometryChange` (120Hz smooth, zero PreferenceKey jitter).
struct GooeyRefreshScrollView<Content: View>: View {
  let accent: Color
  let isRefreshing: Bool
  let onRefresh: () async -> Void
  @ViewBuilder let content: () -> Content

  private let threshold: CGFloat = 70
  @State private var pullDistance: CGFloat = 0
  @State private var armed = false
  @State private var localRefreshing = false

  private var showingLoader: Bool {
    localRefreshing || isRefreshing
  }

  var body: some View {
    ScrollView {
      VStack(spacing: 0) {
        if showingLoader || pullDistance > 2 {
          GooeyRefreshIndicator(
            pullDistance: pullDistance,
            threshold: threshold,
            isRefreshing: showingLoader,
            accent: accent
          )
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
        } else if armed && newPull < 18 {
          armed = false
          triggerRefresh()
        }
      }
    }
    .onScrollPhaseChange { _, newPhase in
      if newPhase == .decelerating || newPhase == .idle {
        if armed && !showingLoader {
          armed = false
          triggerRefresh()
        }
      }
    }
  }

  private func triggerRefresh() {
    guard !localRefreshing else { return }
    withAnimation(.spring(response: 0.32, dampingFraction: 0.78)) {
      localRefreshing = true
    }
    Task {
      let start = Date()
      await onRefresh()
      // Keep the gooey droplets visible briefly so fast 40ms syncs feel intentional
      let elapsed = Date().timeIntervalSince(start)
      if elapsed < 0.45 {
        try? await Task.sleep(nanoseconds: UInt64((0.45 - elapsed) * 1_000_000_000))
      }
      await MainActor.run {
        withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) {
          localRefreshing = false
        }
      }
    }
  }
}
