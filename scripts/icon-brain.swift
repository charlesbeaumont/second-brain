// Second Brain — Twin Mind (Split Orb) icon in traditional Japanese colours (dentō-shoku).
//
// Two hand-carved hemispheres separated by a clean vertical channel of paper — First Mind &
// Second Brain — printed like a Kyoto woodblock / hanko stamp on textured washi.
//
// Colours from nipponcolors.com:
//   SHIRONERI 白練 #FCFAF2   KINARI 生成 #FBFAF5   TORINOKO 鳥の子 #DAC9A6
//   KON 紺 #0F2540           SUMI 墨 #1C1C1C       AI 藍 #0D5661
//   BENGARA 弁柄 #9A5034     KAKISHIBU 柿渋 #A35E47 SYOJYOHI 猩々緋 #E83015
//   KUCHIBA 朽葉 #E2943B     UGUISU 鶯 #6C6A2D
//
// Usage:
//   swift scripts/icon-brain.swift <out-dir> [variant …]
//   swift scripts/icon-brain.swift --tray <out-png>
//   swift scripts/icon-brain.swift --ios <out-png>
import AppKit
import CoreGraphics

struct Variant {
  let name: String
  let tile: UInt32
  let ink: UInt32
  let note: String
}

let variants: [Variant] = [
  Variant(name: "1-kon-shironeri", tile: 0xFCFAF2, ink: 0x0F2540, note: "Kon (deep navy) on Shironeri (silk-white)"),
  Variant(name: "2-sumi-kinari", tile: 0xFBFAF5, ink: 0x1C1C1C, note: "Sumi (ink) on Kinari (unbleached paper)"),
  Variant(name: "3-ai-shironeri", tile: 0xFCFAF2, ink: 0x0D5661, note: "Ai (indigo) on Shironeri"),
  Variant(name: "4-bengara-shironeri", tile: 0xFCFAF2, ink: 0x9A5034, note: "Bengara (red iron oxide) on Shironeri"),
  Variant(name: "5-kakishibu-torinoko", tile: 0xDAC9A6, ink: 0xA35E47, note: "Kakishibu (persimmon) on Torinoko"),
  Variant(name: "6-shironeri-kon", tile: 0x0F2540, ink: 0xFCFAF2, note: "Shironeri on Kon (navy)"),
  Variant(name: "7-kuchiba-kon", tile: 0x0F2540, ink: 0xE2943B, note: "Kuchiba (autumn gold) on Kon"),
  Variant(name: "8-syojyohi-shironeri", tile: 0xFCFAF2, ink: 0xE83015, note: "Syojyohi (hanko vermilion) on Shironeri"),
]

let size: CGFloat = 1024
let body = CGRect(x: 100, y: 100, width: 824, height: 824)
let radius: CGFloat = 185

func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
  CGColor(
    srgbRed: CGFloat((hex >> 16) & 0xFF) / 255,
    green: CGFloat((hex >> 8) & 0xFF) / 255,
    blue: CGFloat(hex & 0xFF) / 255,
    alpha: a
  )
}

func shade(_ hex: UInt32, _ f: CGFloat) -> CGColor {
  let r = CGFloat((hex >> 16) & 0xFF) / 255
  let g = CGFloat((hex >> 8) & 0xFF) / 255
  let b = CGFloat(hex & 0xFF) / 255
  return CGColor(srgbRed: min(1, r * f), green: min(1, g * f), blue: min(1, b * f), alpha: 1)
}

func luminance(_ hex: UInt32) -> CGFloat {
  0.2126 * CGFloat((hex >> 16) & 0xFF) / 255
    + 0.7152 * CGFloat((hex >> 8) & 0xFF) / 255
    + 0.0722 * CGFloat(hex & 0xFF) / 255
}

struct RNG {
  var s: UInt64
  mutating func next() -> CGFloat {
    s ^= s << 13
    s ^= s >> 7
    s ^= s << 17
    return CGFloat(s % 1_000_000) / 1_000_000
  }
  mutating func j(_ v: CGFloat, _ amp: CGFloat = 5) -> CGFloat { v + (next() - 0.5) * amp }
}

/// Twin Mind (Staggered Split Orb): two facing hemispheres gently offset vertically,
/// separated by a crisp vertical paper channel.
func twinMindPath(
  center c: CGPoint,
  radius R: CGFloat,
  gap: CGFloat,
  stagger: CGFloat,
  rng: inout RNG?
) -> CGPath {
  let p = CGMutablePath()
  let halfAngle = acos(gap / R)
  let dy = sin(halfAngle) * R

  // Left hemisphere (gently nudged up, crisp straight inner edge)
  let cL = CGPoint(x: c.x, y: c.y + stagger)
  p.move(to: CGPoint(x: cL.x - gap, y: cL.y + dy))
  p.addArc(center: cL, radius: R, startAngle: .pi - halfAngle, endAngle: .pi + halfAngle, clockwise: false)
  p.closeSubpath()

  // Right hemisphere (gently nudged down, crisp straight inner edge)
  let cR = CGPoint(x: c.x, y: c.y - stagger)
  p.move(to: CGPoint(x: cR.x + gap, y: cR.y - dy))
  p.addArc(center: cR, radius: R, startAngle: -halfAngle, endAngle: halfAngle, clockwise: false)
  p.closeSubpath()

  return p
}

func drawWashiAndInk(
  ctx: CGContext,
  tileRect: CGRect,
  clipPath: CGPath,
  markCenter: CGPoint,
  markRadius: CGFloat,
  markGap: CGFloat,
  markStagger: CGFloat,
  variant v: Variant
) {
  var rng = RNG(s: 0x5EED_CA55)
  let darkTile = luminance(v.tile) < 0.45

  ctx.saveGState()
  ctx.addPath(clipPath)
  ctx.clip()

  let grad = CGGradient(
    colorsSpace: CGColorSpace(name: CGColorSpace.sRGB),
    colors: [shade(v.tile, 0.95), shade(v.tile, 1.03)] as CFArray,
    locations: [0, 1]
  )!
  ctx.drawLinearGradient(
    grad,
    start: CGPoint(x: 0, y: tileRect.minY),
    end: CGPoint(x: 0, y: tileRect.maxY),
    options: []
  )

  // Washi fine grain (70,000 specks)
  for _ in 0..<70_000 {
    let x = tileRect.minX + rng.next() * tileRect.width
    let y = tileRect.minY + rng.next() * tileRect.height
    let s = 1 + rng.next() * 2.2
    let light = rng.next() > 0.5
    ctx.setFillColor(light ? rgb(0xFFFFFF, 0.05 + rng.next() * 0.05) : rgb(0x5A4630, 0.035 + rng.next() * 0.04))
    ctx.fill(CGRect(x: x, y: y, width: s, height: s))
  }

  // 70 kozo fibres
  ctx.setLineCap(.round)
  for _ in 0..<70 {
    let x = tileRect.minX + rng.next() * tileRect.width
    let y = tileRect.minY + rng.next() * tileRect.height
    let len = 60 + rng.next() * 170
    let ang = rng.next() * .pi
    let bend = (rng.next() - 0.5) * 50
    ctx.move(to: CGPoint(x: x, y: y))
    ctx.addQuadCurve(
      to: CGPoint(x: x + cos(ang) * len, y: y + sin(ang) * len),
      control: CGPoint(x: x + cos(ang) * len / 2 + bend, y: y + sin(ang) * len / 2 - bend)
    )
    ctx.setStrokeColor(darkTile ? rgb(0xFFFFFF, 0.06) : rgb(0x6B5536, 0.07 + rng.next() * 0.05))
    ctx.setLineWidth(1.2 + rng.next() * 1.4)
    ctx.strokePath()
  }

  // Printed woodblock Twin Mind mark
  var optionalRng: RNG? = rng
  let shape = twinMindPath(
    center: markCenter,
    radius: markRadius,
    gap: markGap,
    stagger: markStagger,
    rng: &optionalRng
  )
  rng = optionalRng!

  ctx.saveGState()
  ctx.addPath(shape)
  ctx.clip()
  ctx.setFillColor(rgb(v.ink))
  ctx.fill(tileRect)

  // 260 ink density blotches
  let pad = markRadius + markStagger
  for _ in 0..<260 {
    let x = markCenter.x - pad + rng.next() * (pad * 2)
    let y = markCenter.y - pad + rng.next() * (pad * 2)
    let r = 30 + rng.next() * 90
    if darkTile {
      ctx.setFillColor(rng.next() > 0.5 ? rgb(0xFFFFFF, 0.05) : rgb(v.tile, 0.035))
    } else {
      ctx.setFillColor(rng.next() > 0.5 ? rgb(0xFFFFFF, 0.025) : rgb(0x000000, 0.03))
    }
    ctx.fillEllipse(in: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
  }

  // 26,000 paper show-through specks
  for _ in 0..<26_000 {
    let x = markCenter.x - pad + rng.next() * (pad * 2)
    let y = markCenter.y - pad + rng.next() * (pad * 2)
    let s = 1 + rng.next() * 2.6
    ctx.setFillColor(rgb(v.tile, darkTile ? 0.05 + rng.next() * 0.12 : 0.10 + rng.next() * 0.22))
    ctx.fill(CGRect(x: x, y: y, width: s, height: s))
  }
  ctx.restoreGState()

  // 3px pooled ink stamp rim
  ctx.addPath(shape)
  ctx.setStrokeColor(darkTile ? rgb(v.tile, 0.25) : rgb(0x000000, 0.10))
  ctx.setLineWidth(3)
  ctx.strokePath()
  ctx.restoreGState()
}

func renderMac(_ v: Variant) -> CGImage {
  let ctx = CGContext(
    data: nil, width: Int(size), height: Int(size), bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  let tile = CGPath(roundedRect: body, cornerWidth: radius, cornerHeight: radius, transform: nil)
  let darkTile = luminance(v.tile) < 0.45

  ctx.saveGState()
  ctx.setShadow(offset: CGSize(width: 0, height: -10), blur: 24, color: rgb(0x000000, 0.28))
  ctx.addPath(tile)
  ctx.setFillColor(rgb(v.tile))
  ctx.fillPath()
  ctx.restoreGState()

  drawWashiAndInk(
    ctx: ctx,
    tileRect: body,
    clipPath: tile,
    markCenter: CGPoint(x: 512, y: 512),
    markRadius: 278,
    markGap: 22,
    markStagger: 16,
    variant: v
  )

  ctx.addPath(CGPath(roundedRect: body.insetBy(dx: 1.5, dy: 1.5), cornerWidth: radius - 1, cornerHeight: radius - 1, transform: nil))
  ctx.setStrokeColor(rgb(0xFFFFFF, darkTile ? 0.16 : 0.0))
  ctx.setLineWidth(3)
  ctx.strokePath()

  return ctx.makeImage()!
}

/// Full-bleed 1024x1024 iOS AppIcon (iOS applies its own squircle mask & shadow).
func renderIos(_ v: Variant) -> CGImage {
  let full = CGRect(x: 0, y: 0, width: size, height: size)
  let ctx = CGContext(
    data: nil, width: Int(size), height: Int(size), bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  let clip = CGPath(rect: full, transform: nil)
  drawWashiAndInk(
    ctx: ctx,
    tileRect: full,
    clipPath: clip,
    markCenter: CGPoint(x: 512, y: 512),
    markRadius: 340,
    markGap: 27,
    markStagger: 20,
    variant: v
  )
  return ctx.makeImage()!
}

/// Full-bleed 1024x1024 Royal Sapphire iOS AppIcon (smooth luminous gradient + crisp white Twin Mind).
func renderIosSapphire() -> CGImage {
  let cs = CGColorSpace(name: CGColorSpace.sRGB)!
  let ctx = CGContext(
    data: nil, width: Int(size), height: Int(size), bitsPerComponent: 8, bytesPerRow: 0,
    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!

  let bgGrad = CGGradient(colorsSpace: cs, colors: [rgb(0x162C9E), rgb(0x2B52E8)] as CFArray, locations: [0, 1])!
  ctx.drawLinearGradient(bgGrad, start: CGPoint(x: 512, y: 0), end: CGPoint(x: 512, y: size), options: [])

  let glow = CGGradient(colorsSpace: cs, colors: [rgb(0x5482FF, 0.34), rgb(0x5482FF, 0.0)] as CFArray, locations: [0, 1])!
  ctx.drawRadialGradient(
    glow,
    startCenter: CGPoint(x: 512, y: 680), startRadius: 0,
    endCenter: CGPoint(x: 512, y: 540), endRadius: 680,
    options: []
  )

  var noRng: RNG? = nil
  let shape = twinMindPath(
    center: CGPoint(x: 512, y: 512),
    radius: 324,
    gap: 27,
    stagger: 20,
    rng: &noRng
  )

  ctx.saveGState()
  ctx.setShadow(offset: CGSize(width: 0, height: -16), blur: 44, color: rgb(0x000000, 0.30))
  ctx.addPath(shape)
  ctx.setFillColor(rgb(0xEEF3FF))
  ctx.fillPath()
  ctx.restoreGState()

  ctx.saveGState()
  ctx.addPath(shape)
  ctx.clip()
  let orbGrad = CGGradient(colorsSpace: cs, colors: [rgb(0xEEF3FF), rgb(0xFFFFFF)] as CFArray, locations: [0, 1])!
  ctx.drawLinearGradient(orbGrad, start: CGPoint(x: 512, y: 120), end: CGPoint(x: 512, y: 904), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
  ctx.restoreGState()

  return ctx.makeImage()!
}

/// Crisp 44x44 (@2x 22pt) macOS menu-bar template icon (pure black silhouette on transparent).
func renderTray() -> CGImage {
  let s: CGFloat = 44
  let ctx = CGContext(
    data: nil, width: Int(s), height: Int(s), bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  var noRng: RNG? = nil
  let mark = twinMindPath(
    center: CGPoint(x: s / 2, y: s / 2),
    radius: 16.5,
    gap: 2.2,
    stagger: 1.4,
    rng: &noRng
  )
  ctx.addPath(mark)
  ctx.setFillColor(rgb(0x000000, 1))
  ctx.fillPath()
  return ctx.makeImage()!
}

func savePng(_ img: CGImage, to path: String) {
  let url = URL(fileURLWithPath: path)
  try! NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:])!.write(to: url)
}

let args = Array(CommandLine.arguments.dropFirst())
if args.first == "--tray" {
  let out = args.dropFirst().first ?? "resources/TrayIcon.png"
  savePng(renderTray(), to: out)
  print("Wrote menu-bar tray icon -> \(out)")
} else if args.first == "--ios-sapphire" {
  let out = args.dropFirst().first ?? "clients/ios/Resources/Assets.xcassets/AppIconKon.appiconset/AppIconKon-1024.png"
  savePng(renderIosSapphire(), to: out)
  print("Wrote iOS Royal Sapphire AppIcon -> \(out)")
} else if args.first == "--ios" {
  let out = args.dropFirst().first ?? "clients/ios/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png"
  let variantArg = args.dropFirst(2).first
  let chosen = variantArg.flatMap { name in variants.first { $0.name == name } } ?? variants[0]
  savePng(renderIos(chosen), to: out)
  print("Wrote iOS full-bleed AppIcon (\(chosen.name)) -> \(out)")
} else {
  let outDir = args.first ?? "resources"
  let wanted = Set(args.dropFirst())
  try? FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)
  for v in variants where wanted.isEmpty || wanted.contains(v.name) {
    let out = URL(fileURLWithPath: outDir).appendingPathComponent("\(v.name).png").path
    savePng(renderMac(v), to: out)
    print("\(v.name)  \(v.note)")
  }
}
