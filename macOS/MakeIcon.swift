import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

// Draw the public web/icon.svg shapes on the macOS icon grid. No external icon asset is read.
func color(_ hex: Int) -> CGColor {
    CGColor(red: CGFloat((hex >> 16) & 255) / 255,
            green: CGFloat((hex >> 8) & 255) / 255,
            blue: CGFloat(hex & 255) / 255, alpha: 1)
}
func icon(pixels: Int, output: URL) throws {
    guard let context = CGContext(data: nil, width: pixels, height: pixels,
        bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
        throw CocoaError(.fileWriteUnknown)
    }
    let scale = CGFloat(pixels) / 64
    context.translateBy(x: 6 * scale, y: 58 * scale)
    context.scaleBy(x: scale * 52 / 64, y: -scale * 52 / 64)
    func rounded(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ radius: CGFloat, _ fill: Int) {
        let rect = CGRect(x: x, y: y, width: w, height: h)
        context.addPath(CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil))
        context.setFillColor(color(fill))
        context.fillPath()
    }
    rounded(0, 0, 64, 64, 15, 0x1664ec)
    context.move(to: CGPoint(x: 13, y: 22))
    context.addLine(to: CGPoint(x: 44, y: 13))
    context.addQuadCurve(to: CGPoint(x: 49, y: 17), control: CGPoint(x: 49, y: 12))
    context.addLine(to: CGPoint(x: 49, y: 23))
    context.addLine(to: CGPoint(x: 13, y: 30))
    context.closePath()
    context.setFillColor(color(0x8df1ce))
    context.fillPath()
    rounded(11, 21, 42, 31, 7, 0xffffff)
    rounded(34, 30, 21, 13, 6.5, 0x0c3f9f)
    context.setFillColor(color(0xffffff))
    context.fillEllipse(in: CGRect(x: 38.6, y: 34.1, width: 4.8, height: 4.8))
    guard let image = context.makeImage(),
          let destination = CGImageDestinationCreateWithURL(output as CFURL, UTType.png.identifier as CFString, 1, nil) else {
        throw CocoaError(.fileWriteUnknown)
    }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
}

// Store the PNG representations in an ICNS container without invoking system
// icon conversion services. Each chunk uses a 4-byte type and big-endian size.
func chunk(_ type: String, _ body: Data) -> Data {
    var bytes = Data(type.utf8)
    var length = UInt32(8 + body.count).bigEndian
    withUnsafeBytes(of: &length) { bytes.append(contentsOf: $0) }
    bytes.append(body)
    return bytes
}

let formats = [
    ("icp4", 16), ("icp5", 32), ("ic07", 128), ("ic08", 256), ("ic09", 512),
    ("ic11", 32), ("ic12", 64), ("ic13", 256), ("ic14", 512), ("ic10", 1024)
]
let output = URL(fileURLWithPath: CommandLine.arguments[1])
let temp = output.deletingLastPathComponent().appendingPathComponent(UUID().uuidString + ".png")
defer { try? FileManager.default.removeItem(at: temp) }
var contents = Data()
for (type, size) in formats {
    try icon(pixels: size, output: temp)
    let png = try Data(contentsOf: temp)
    guard png.starts(with: [137, 80, 78, 71, 13, 10, 26, 10]) else { throw CocoaError(.fileReadCorruptFile) }
    contents.append(chunk(type, png))
}
try chunk("icns", contents).write(to: output, options: .atomic)
