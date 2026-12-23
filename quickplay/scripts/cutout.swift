// Lifts the main subject out of a photo with Apple's Vision framework (the
// same model as "Copy Subject" in Photos). Writes the subject as a PNG with
// transparency, cropped to it, and prints one line of JSON: the cutout's size
// and where the face and its eyes are, both in the cutout and in the original
// photo, as fractions with the origin top left. With several people it keeps the
// largest. Needs macOS 14 or later.
//   swift scripts/cutout.swift <in.jpg> <out.png>
// Exits 3 when it finds no subject.
//
// With --salient it only prints where the eye goes first in a picture (for
// screenshots, which have no one to cut out): {"box": {x, y, w, h}} or
// {"box": null}.
//   swift scripts/cutout.swift --salient <in.jpg>
import AppKit
import CoreImage
import Foundation
import Vision

func fail(_ msg: String, _ code: Int32) -> Never {
  FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
  exit(code)
}

let args = CommandLine.arguments
if args.count == 3 && args[1] == "--salient" {
  guard let image = CIImage(contentsOf: URL(fileURLWithPath: args[2])) else { fail("can't read \(args[2])", 1) }
  let request = VNGenerateAttentionBasedSaliencyImageRequest()
  try VNImageRequestHandler(ciImage: image).perform([request])
  var box: Any = NSNull()
  if let b = request.results?.first?.salientObjects?.max(by: { $0.confidence < $1.confidence })?.boundingBox {
    box = ["x": (Double(b.minX) * 1000).rounded() / 1000, "y": (Double(1 - b.maxY) * 1000).rounded() / 1000, "w": (Double(b.width) * 1000).rounded() / 1000, "h": (Double(b.height) * 1000).rounded() / 1000]
  }
  print(String(data: try JSONSerialization.data(withJSONObject: ["box": box], options: [.sortedKeys]), encoding: .utf8)!)
  exit(0)
}
guard args.count == 3 else { fail("usage: swift scripts/cutout.swift <in> <out.png>", 2) }
let input = URL(fileURLWithPath: args[1])
let output = URL(fileURLWithPath: args[2])

guard let image = CIImage(contentsOf: input, options: [.applyOrientationProperty: true]) else { fail("can't read \(input.path)", 1) }
let W = image.extent.width, H = image.extent.height
let handler = VNImageRequestHandler(ciImage: image)
let subjects = VNGenerateForegroundInstanceMaskRequest()
let faces = VNDetectFaceLandmarksRequest()
try handler.perform([subjects, faces])
guard let result = subjects.results?.first, !result.allInstances.isEmpty else { fail("no subject in \(input.lastPathComponent)", 3) }

// Pixel bounds (origin top left) and pixel count of one instance's mask.
struct Bounds { var x0 = Int.max, y0 = Int.max, x1 = -1, y1 = -1, n = 0 }
func bounds(_ instance: Int) -> Bounds {
  var b = Bounds()
  guard let mask = try? result.generateScaledMaskForImage(forInstances: [instance], from: handler) else { return b }
  CVPixelBufferLockBaseAddress(mask, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }
  let w = CVPixelBufferGetWidth(mask), h = CVPixelBufferGetHeight(mask)
  let row = CVPixelBufferGetBytesPerRow(mask)
  guard let base = CVPixelBufferGetBaseAddress(mask) else { return b }
  for y in stride(from: 0, to: h, by: 2) {
    let p = base.advanced(by: y * row).assumingMemoryBound(to: Float32.self)
    for x in stride(from: 0, to: w, by: 2) where p[x] > 0.5 {
      b.n += 1
      b.x0 = min(b.x0, x); b.x1 = max(b.x1, x)
      b.y0 = min(b.y0, y); b.y1 = max(b.y1, y)
    }
  }
  return b
}
let all = result.allInstances.map { ($0, bounds($0)) }
let (best, box) = all.max(by: { $0.1.n < $1.1.n })!
let bx = CGFloat(box.x0), by = CGFloat(box.y0)
let bw = CGFloat(box.x1 - box.x0 + 2), bh = CGFloat(box.y1 - box.y0 + 2)

let masked = try result.generateMaskedImage(ofInstances: IndexSet(integer: best), from: handler, croppedToInstancesExtent: false)
// Core Image counts y from the bottom.
let crop = CGRect(x: bx, y: H - by - bh, width: bw, height: bh)
let cut = CIImage(cvPixelBuffer: masked).cropped(to: crop).transformed(by: CGAffineTransform(translationX: -crop.minX, y: -crop.minY))
try CIContext().writePNGRepresentation(of: cut, to: output, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)

// The largest face whose centre is on the subject, and its eyes (all in
// pixels, origin top left).
func round3(_ v: CGFloat) -> Double { (Double(v) * 1000).rounded() / 1000 }
let subjectBox = CGRect(x: bx, y: by, width: bw, height: bh)
let found = (faces.results ?? []).map { r -> (CGRect, [CGPoint]) in
  let b = r.boundingBox
  let rect = CGRect(x: b.minX * W, y: (1 - b.maxY) * H, width: b.width * W, height: b.height * H)
  let eyes = [r.landmarks?.leftEye, r.landmarks?.rightEye].compactMap { $0 }.map { eye -> CGPoint in
    let pts = eye.normalizedPoints
    let mx = pts.map { $0.x }.reduce(0, +) / CGFloat(max(1, pts.count))
    let my = pts.map { $0.y }.reduce(0, +) / CGFloat(max(1, pts.count))
    return CGPoint(x: (b.minX + mx * b.width) * W, y: (1 - (b.minY + my * b.height)) * H)
  }
  return (rect, eyes)
}.filter { subjectBox.contains(CGPoint(x: $0.0.midX, y: $0.0.midY)) }
var face: Any = NSNull()
var photoFace: Any = NSNull()
if let (f, eyes) = found.max(by: { $0.0.width * $0.0.height < $1.0.width * $1.0.height }) {
  face = [
    "x": round3((f.minX - bx) / bw), "y": round3((f.minY - by) / bh), "w": round3(f.width / bw), "h": round3(f.height / bh),
    "eyes": eyes.map { ["x": round3(($0.x - bx) / bw), "y": round3(($0.y - by) / bh)] },
  ] as [String: Any]
  photoFace = [
    "x": round3(f.minX / W), "y": round3(f.minY / H), "w": round3(f.width / W), "h": round3(f.height / H),
    "eyes": eyes.map { ["x": round3($0.x / W), "y": round3($0.y / H)] },
  ] as [String: Any]
}
let info: [String: Any] = [
  "w": Int(bw), "h": Int(bh),
  "face": face,
  "photo": [
    "w": Int(W), "h": Int(H),
    "subject": ["x": round3(bx / W), "y": round3(by / H), "w": round3(bw / W), "h": round3(bh / H)],
    "face": photoFace,
  ],
]
let json = try JSONSerialization.data(withJSONObject: info, options: [.sortedKeys])
print(String(data: json, encoding: .utf8)!)
