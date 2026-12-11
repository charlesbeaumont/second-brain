// The Second Brain icon (V9 leaning three-stone cairn) with washi/hanko texture,
// in traditional Japanese colours (dentō-shoku, catalogued on nipponcolors.com).
//
// Colours:
//   SHIRONERI 白練 #FCFAF2   TORINOKO 鳥の子 #DAC9A6   KINARI 生成 #FBFAF5
//   BENGARA 弁柄 #9A5034     KAKISHIBU 柿渋 #A35E47    KUCHIBA 朽葉 #E2943B
//   KON 紺 #0F2540           SUMI 墨 #1C1C1C           UGUISU 鶯 #6C6A2D
//
// Usage:
//   swift scripts/icon-brain.swift <out-dir> [name …]
//   swift scripts/icon-brain.swift --tray <out-path>
import AppKit
import CoreGraphics

struct Variant {
  let name: String
  let tile: UInt32
  let ink: UInt32
  let note: String
}

let variants: [Variant] = [
  Variant(name: "1-bengara-shironeri", tile: 0xFCFAF2, ink: 0x9A5034, note: "Bengara on Shironeri"),
  Variant(name: "2-kakishibu-torinoko", tile: 0xDAC9A6, ink: 0xA35E47, note: "Kakishibu on Torinoko"),
  Variant(name: "3-sumi-kinari", tile: 0xFBFAF5, ink: 0x1C1C1C, note: "Sumi on Kinari"),
  Variant(name: "4-kon-shironeri", tile: 0xFCFAF2, ink: 0x0F2540, note: "Kon on Shironeri"),
  Variant(name: "5-kuchiba-sumi", tile: 0x1C1C1C, ink: 0xE2943B, note: "Kuchiba on Sumi"),
  Variant(name: "6-shironeri-bengara", tile: 0x9A5034, ink: 0xFCFAF2, note: "Shironeri on Bengara"),
  Variant(name: "7-uguisu-kinari", tile: 0xFBFAF5, ink: 0x6C6A2D, note: "Uguisu on Kinari"),
  Variant(name: "8-kuchiba-kon", tile: 0x0F2540, ink: 0xE2943B, note: "Kuchiba on Kon"),
]

let args = Array(CommandLine.arguments.dropFirst())
let outDir = args.first ?? "."
let wanted = Set(args.dropFirst())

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
}

/// Maps normalized 0..100 SVG coordinates (tile at 4..96) into CoreGraphics 1024×1024 (tile at 100..924),
/// with a tiny seeded hand-cut nudge so the print never looks machine-perfect.
func pt(_ sx: CGFloat, _ sy: CGFloat, jitter: CGFloat, rng: inout RNG) -> CGPoint {
  let scale: CGFloat = 824.0 / 92.0
  let dx = (rng.next() - 0.5) * jitter
  let dy = (rng.next() - 0.5) * jitter
  return CGPoint(
    x: 100.0 + (sx - 4.0) * scale + dx,
    y: 924.0 - (sy - 4.0) * scale + dy
  )
}

func addStone(
  to path: CGMutablePath,
  start: (CGFloat, CGFloat),
  curves: [((CGFloat, CGFloat), (CGFloat, CGFloat), (CGFloat, CGFloat))],
  jitter: CGFloat,
  rng: inout RNG
) {
  let p0 = pt(start.0, start.1, jitter: jitter, rng: &rng)
  path.move(to: p0)
  for (i, seg) in curves.enumerated() {
    let c1 = pt(seg.0.0, seg.0.1, jitter: jitter, rng: &rng)
    let c2 = pt(seg.1.0, seg.1.1, jitter: jitter, rng: &rng)
    let end = i == curves.count - 1 ? p0 : pt(seg.2.0, seg.2.1, jitter: jitter, rng: &rng)
    path.addCurve(to: end, control1: c1, control2: c2)
  }
  path.closeSubpath()
}

/// V9 — Leaning three-stone river cairn with bold crown pebble.
func brainMark(jitter: CGFloat = 4.0, rng: inout RNG) -> CGPath {
  let path = CGMutablePath()

  // Top crown stone
  addStone(
    to: path,
    start: (34, 34.5),
    curves: [
      ((32, 23.5), (42, 18.5), (52, 20.5)),
      ((61, 22.5), (63.5, 31), (59, 38)),
      ((54, 42), (37, 41.5), (34, 34.5)),
    ],
    jitter: jitter,
    rng: &rng
  )

  // Middle leaning stone
  addStone(
    to: path,
    start: (32, 54),
    curves: [
      ((30, 43.5), (45, 40.5), (59.5, 42)),
      ((72, 43.5), (78.5, 48.5), (75, 57)),
      ((71.5, 62), (35.5, 61.5), (32, 54)),
    ],
    jitter: jitter,
    rng: &rng
  )

  // Grounded base stone
  addStone(
    to: path,
    start: (19.5, 73),
    curves: [
      ((19.5, 62), (35, 60.5), (51.5, 61.5)),
      ((68, 62.5), (80, 66.5), (77.5, 75.5)),
      ((75, 82), (20.5, 81), (19.5, 73)),
    ],
    jitter: jitter,
    rng: &rng
  )

  return path
}

func render(_ v: Variant) -> CGImage {
  var rng = RNG(s: 0x5EED_C209)
  let ctx = CGContext(
    data: nil,
    width: Int(size),
    height: Int(size),
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  let tile = CGPath(roundedRect: body, cornerWidth: radius, cornerHeight: radius, transform: nil)
  let darkTile = luminance(v.tile) < 0.45

  ctx.saveGState()
  ctx.setShadow(offset: CGSize(width: 0, height: -10), blur: 24, color: rgb(0x000000, 0.28))
  ctx.addPath(tile)
  ctx.setFillColor(rgb(v.tile))
  ctx.fillPath()
  ctx.restoreGState()

  ctx.saveGState()
  ctx.addPath(tile)
  ctx.clip()
  let grad = CGGradient(
    colorsSpace: CGColorSpace(name: CGColorSpace.sRGB),
    colors: [shade(v.tile, 0.95), shade(v.tile, 1.03)] as CFArray,
    locations: [0, 1]
  )!
  ctx.drawLinearGradient(grad, start: CGPoint(x: 0, y: 100), end: CGPoint(x: 0, y: 924), options: [])

  // Washi grain
  for _ in 0..<70_000 {
    let x = 100 + rng.next() * 824
    let y = 100 + rng.next() * 824
    let s = 1 + rng.next() * 2.2
    let light = rng.next() > 0.5
    ctx.setFillColor(
      light ? rgb(0xFFFFFF, 0.05 + rng.next() * 0.05) : rgb(0x5A4630, 0.035 + rng.next() * 0.04)
    )
    ctx.fill(CGRect(x: x, y: y, width: s, height: s))
  }

  // Kozo fibres
  ctx.setLineCap(.round)
  for _ in 0..<70 {
    let x = 100 + rng.next() * 824
    let y = 100 + rng.next() * 824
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

  // Printed V9 cairn
  let shape = brainMark(jitter: 4.0, rng: &rng)
  ctx.saveGState()
  ctx.addPath(shape)
  ctx.clip()
  ctx.setFillColor(rgb(v.ink))
  ctx.fill(body)

  // Ink mottling
  for _ in 0..<260 {
    let x = 180 + rng.next() * 664
    let y = 180 + rng.next() * 664
    let r = 30 + rng.next() * 90
    if darkTile {
      ctx.setFillColor(rng.next() > 0.5 ? rgb(0xFFFFFF, 0.05) : rgb(v.tile, 0.035))
    } else {
      ctx.setFillColor(rng.next() > 0.5 ? rgb(0xFFFFFF, 0.025) : rgb(0x000000, 0.03))
    }
    ctx.fillEllipse(in: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
  }

  // Paper showing through
  for _ in 0..<26_000 {
    let x = 180 + rng.next() * 664
    let y = 180 + rng.next() * 664
    let s = 1 + rng.next() * 2.6
    ctx.setFillColor(rgb(v.tile, darkTile ? 0.05 + rng.next() * 0.12 : 0.10 + rng.next() * 0.22))
    ctx.fill(CGRect(x: x, y: y, width: s, height: s))
  }
  ctx.restoreGState()

  // Stamp rim
  ctx.addPath(shape)
  ctx.setStrokeColor(darkTile ? rgb(v.tile, 0.25) : rgb(0x000000, 0.10))
  ctx.setLineWidth(3)
  ctx.strokePath()
  ctx.restoreGState()

  // Subtle inner edge on dark tiles
  ctx.addPath(
    CGPath(
      roundedRect: body.insetBy(dx: 1.5, dy: 1.5),
      cornerWidth: radius - 1,
      cornerHeight: radius - 1,
      transform: nil
    )
  )
  ctx.setStrokeColor(rgb(0xFFFFFF, darkTile ? 0.16 : 0.0))
  ctx.setLineWidth(3)
  ctx.strokePath()

  return ctx.makeImage()!
}

func renderTray() -> CGImage {
  var rng = RNG(s: 0x5EED_C209)
  let s: CGFloat = 44
  let ctx = CGContext(
    data: nil,
    width: Int(s),
    height: Int(s),
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  ctx.scaleBy(x: s / 740, y: s / 740)
  ctx.translateBy(x: -142, y: -142)
  let shape = brainMark(jitter: 0, rng: &rng)
  ctx.addPath(shape)
  ctx.setFillColor(rgb(0x000000, 1))
  ctx.fillPath()
  return ctx.makeImage()!
}

func renderIos(_ v: Variant) -> CGImage {
  var rng = RNG(s: 0x5EED_C209)
  let full = CGRect(x: 0, y: 0, width: size, height: size)
  let ctx = CGContext(
    data: nil,
    width: Int(size),
    height: Int(size),
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  let darkTile = luminance(v.tile) < 0.45

  let grad = CGGradient(
    colorsSpace: CGColorSpace(name: CGColorSpace.sRGB),
    colors: [shade(v.tile, 0.95), shade(v.tile, 1.03)] as CFArray,
    locations: [0, 1]
  )!
  ctx.drawLinearGradient(grad, start: CGPoint(x: 0, y: 0), end: CGPoint(x: 0, y: size), options: [])

  for _ in 0..<85_000 {
    let x = rng.next() * size
    let y = rng.next() * size
    let s = 1 + rng.next() * 2.2
    let light = rng.next() > 0.5
    ctx.setFillColor(
      light ? rgb(0xFFFFFF, 0.05 + rng.next() * 0.05) : rgb(0x5A4630, 0.035 + rng.next() * 0.04)
    )
    ctx.fill(CGRect(x: x, y: y, width: s, height: s))
  }

  ctx.setLineCap(.round)
  for _ in 0..<85 {
    let x = rng.next() * size
    let y = rng.next() * size
    let len = 70 + rng.next() * 200
    let ang = rng.next() * .pi
    let bend = (rng.next() - 0.5) * 60
    ctx.move(to: CGPoint(x: x, y: y))
    ctx.addQuadCurve(
      to: CGPoint(x: x + cos(ang) * len, y: y + sin(ang) * len),
      control: CGPoint(x: x + cos(ang) * len / 2 + bend, y: y + sin(ang) * len / 2 - bend)
    )
    ctx.setStrokeColor(darkTile ? rgb(0xFFFFFF, 0.06) : rgb(0x6B5536, 0.07 + rng.next() * 0.05))
    ctx.setLineWidth(1.3 + rng.next() * 1.5)
    ctx.strokePath()
  }

  // Scale mark up slightly from 824-tile proportion to 1024 full-bleed iOS canvas
  ctx.saveGState()
  ctx.translateBy(x: 512, y: 512)
  ctx.scaleBy(x: 1024.0 / 824.0, y: 1024.0 / 824.0)
  ctx.translateBy(x: -512, y: -512)
  let shape = brainMark(jitter: 4.0, rng: &rng)
  ctx.saveGState()
  ctx.addPath(shape)
  ctx.clip()
  ctx.setFillColor(rgb(v.ink))
  ctx.fill(full)

  for _ in 0..<260 {
    let x = 160 + rng.next() * 704
    let y = 160 + rng.next() * 704
    let r = 30 + rng.next() * 90
    if darkTile {
      ctx.setFillColor(rng.next() > 0.5 ? rgb(0xFFFFFF, 0.05) : rgb(v.tile, 0.035))
    } else {
      ctx.setFillColor(rng.next() > 0.5 ? rgb(0xFFFFFF, 0.025) : rgb(0x000000, 0.03))
    }
    ctx.fillEllipse(in: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
  }

  for _ in 0..<26_000 {
    let x = 160 + rng.next() * 704
    let y = 160 + rng.next() * 704
    let s = 1 + rng.next() * 2.6
    ctx.setFillColor(rgb(v.tile, darkTile ? 0.05 + rng.next() * 0.12 : 0.10 + rng.next() * 0.22))
    ctx.fill(CGRect(x: x, y: y, width: s, height: s))
  }
  ctx.restoreGState()

  ctx.addPath(shape)
  ctx.setStrokeColor(darkTile ? rgb(v.tile, 0.25) : rgb(0x000000, 0.10))
  ctx.setLineWidth(3)
  ctx.strokePath()
  ctx.restoreGState()

  return ctx.makeImage()!
}

if args.first == "--tray" {
  let outPath = args.dropFirst().first ?? "TrayIcon.png"
  let url = URL(fileURLWithPath: outPath)
  try! NSBitmapImageRep(cgImage: renderTray()).representation(using: .png, properties: [:])!.write(
    to: url
  )
  print("tray  \(outPath)")
} else if args.first == "--ios" {
  let outPath = args.dropFirst().first ?? "AppIcon-iOS-1024.png"
  let url = URL(fileURLWithPath: outPath)
  let v = variants[0]
  try! NSBitmapImageRep(cgImage: renderIos(v)).representation(using: .png, properties: [:])!.write(
    to: url
  )
  print("ios   \(outPath)  \(v.note)")
} else {
  for v in variants where wanted.isEmpty || wanted.contains(v.name) {
    let url = URL(fileURLWithPath: outDir).appendingPathComponent("\(v.name).png")
    try! NSBitmapImageRep(cgImage: render(v)).representation(using: .png, properties: [:])!.write(
      to: url
    )
    print("\(v.name)  \(v.note)")
  }
}
