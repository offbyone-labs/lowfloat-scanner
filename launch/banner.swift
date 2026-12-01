// Draws the $SCAN launch banner (16:9 for X posts) and a 3:1 header variant.
// Run from this folder:  swift banner.swift
// Palette per CLAUDE.md: black #0A0A0A, amber #FFB547, red only for COPYCAT. No gradients, no emoji.
// The bars are an abstract picture of the score table. They carry no numbers, so nothing reads as a stat.
import AppKit

func hex(_ s: String, _ a: CGFloat = 1) -> NSColor {
    let v = Int(s.dropFirst(), radix: 16)!
    return NSColor(srgbRed: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255,
                   blue: CGFloat(v & 255) / 255, alpha: a)
}
let BG = hex("#0A0A0A"), AMBER = hex("#FFB547"), INK = hex("#EDEAE3"), MUTED = hex("#9D988F")
let RED = hex("#FF5B4F"), DIM = hex("#FFB547", 0.38), LINE = hex("#2A2824")

func render(_ w: CGFloat, _ h: CGFloat, scale: CGFloat, to path: String, _ draw: (CGContext) -> Void) {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(w * scale), pixelsHigh: Int(h * scale),
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let g = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.saveGraphicsState()
    let flipped = NSGraphicsContext(cgContext: g.cgContext, flipped: true)
    NSGraphicsContext.current = flipped
    let c = g.cgContext
    c.scaleBy(x: scale, y: scale); c.translateBy(x: 0, y: h); c.scaleBy(x: 1, y: -1) // top-left origin
    draw(c)
    NSGraphicsContext.restoreGraphicsState()
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

func text(_ s: String, x: CGFloat, y: CGFloat, font: NSFont, color: NSColor, kern: CGFloat = 0) {
    let attr: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color, .kern: kern]
    (s as NSString).draw(at: NSPoint(x: x, y: y), withAttributes: attr)
}

func mono(_ size: CGFloat, _ w: NSFont.Weight = .regular) -> NSFont { .monospacedSystemFont(ofSize: size, weight: w) }

func rect(_ c: CGContext, _ r: CGRect, _ col: NSColor) { c.setFillColor(col.cgColor); c.fill(r) }

// Corner brackets (the coin mark) around a box.
func brackets(_ c: CGContext, _ r: CGRect, arm: CGFloat, t: CGFloat, _ col: NSColor) {
    let (x0, y0, x1, y1) = (r.minX, r.minY, r.maxX, r.maxY)
    for (x, y, dx, dy) in [(x0, y0, 1.0, 1.0), (x1, y0, -1.0, 1.0), (x0, y1, 1.0, -1.0), (x1, y1, -1.0, -1.0)] {
        rect(c, CGRect(x: dx > 0 ? x : x - arm, y: dy > 0 ? y : y - t, width: arm, height: t), col)
        rect(c, CGRect(x: dx > 0 ? x : x - t, y: dy > 0 ? y : y - arm, width: t, height: arm), col)
    }
}

// Abstract feed: rows of score bars. One row is red (the copycat flag colour) with a "COPYCAT" tag.
func feed(_ c: CGContext, x: CGFloat, y: CGFloat, w: CGFloat, rowH: CGFloat, fracs: [CGFloat], copyRow: Int, live: Int) {
    for (i, f) in fracs.enumerated() {
        let ry = y + CGFloat(i) * rowH
        rect(c, CGRect(x: x, y: ry + rowH - 2, width: w, height: 2), LINE)
        let barH = rowH * 0.34, by = ry + (rowH - barH) / 2
        let col = i == copyRow ? RED : (i == live ? AMBER : DIM)
        rect(c, CGRect(x: x + 16, y: by, width: (w * 0.62) * f, height: barH), col)
        if i == copyRow {
            let tag = "COPYCAT", font = mono(rowH * 0.26, .bold)
            let tw = (tag as NSString).size(withAttributes: [.font: font, .kern: 2]).width
            let tx = x + w - tw - 36, th = rowH * 0.46, ty = ry + (rowH - th) / 2
            c.setStrokeColor(RED.cgColor); c.setLineWidth(2)
            c.stroke(CGRect(x: tx - 12, y: ty, width: tw + 24, height: th))
            text(tag, x: tx, y: ty + (th - font.capHeight) / 2 - font.ascender + font.capHeight, font: font, color: RED, kern: 2)
        } else if i == live {
            rect(c, CGRect(x: x + w - 60, y: ry + rowH / 2 - 7, width: 14, height: 14), AMBER) // LIVE dot (square)
        }
    }
}

let fracs: [CGFloat] = [0.92, 0.55, 0.30, 0.78, 0.44]

// 1) X post banner, 1600x900 (16:9), rendered at 2x.
render(1600, 900, scale: 2, to: "scan-banner-1600x900.png") { c in
    rect(c, CGRect(x: 0, y: 0, width: 1600, height: 900), BG)
    let L: CGFloat = 110
    text("LOWFLOAT LABS  /  01", x: L, y: 120, font: mono(26, .medium), color: MUTED, kern: 4)
    text("LAUNCH", x: L - 6, y: 200, font: mono(124, .bold), color: INK, kern: 2)
    text("SCANNER", x: L - 6, y: 335, font: mono(124, .bold), color: INK, kern: 2)
    text("$SCAN", x: L, y: 500, font: mono(64, .bold), color: AMBER, kern: 3)
    text("The newest Pons launches,", x: L, y: 600, font: mono(32), color: INK)
    text("scored 0-100. Copycats in red.", x: L, y: 645, font: mono(32), color: INK)
    rect(c, CGRect(x: L, y: 740, width: 56, height: 4), AMBER)
    text("scanner.quintelagent.com", x: L, y: 765, font: mono(30, .medium), color: AMBER)

    let box = CGRect(x: 960, y: 160, width: 530, height: 580)
    brackets(c, box, arm: 90, t: 14, AMBER)
    feed(c, x: box.minX + 40, y: box.minY + 60, w: box.width - 80, rowH: 92, fracs: fracs, copyRow: 2, live: 0)
}

// 2) Header / wide variant, 1500x500 (3:1), rendered at 2x.
render(1500, 500, scale: 2, to: "scan-header-1500x500.png") { c in
    rect(c, CGRect(x: 0, y: 0, width: 1500, height: 500), BG)
    let L: CGFloat = 90
    text("LOWFLOAT LABS  /  01", x: L, y: 92, font: mono(20, .medium), color: MUTED, kern: 3)
    text("LAUNCH SCANNER", x: L - 4, y: 140, font: mono(78, .bold), color: INK, kern: 1)
    text("$SCAN", x: L, y: 250, font: mono(44, .bold), color: AMBER, kern: 2)
    text("The newest Pons launches, scored 0-100.", x: L, y: 330, font: mono(24), color: INK)
    text("scanner.quintelagent.com", x: L, y: 380, font: mono(24, .medium), color: AMBER)

    let box = CGRect(x: 1010, y: 70, width: 400, height: 360)
    brackets(c, box, arm: 64, t: 10, AMBER)
    feed(c, x: box.minX + 28, y: box.minY + 40, w: box.width - 56, rowH: 56, fracs: fracs, copyRow: 2, live: 0)
}
print("wrote scan-banner-1600x900.png, scan-header-1500x500.png")
