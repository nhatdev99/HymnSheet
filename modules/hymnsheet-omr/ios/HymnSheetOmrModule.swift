import Compression
import CoreGraphics
import ExpoModulesCore
import Foundation
import PDFKit
import UIKit
import Vision

enum HymnSheetOmrError: Error, LocalizedError {
  case invalidUri(String)
  case pdfLoadFailed
  case imageLoadFailed
  case unzipFailed(String)
  case inferenceFailed(String)

  var errorDescription: String? {
    switch self {
    case .invalidUri(let msg): return "Đường dẫn tệp không hợp lệ: \(msg)"
    case .pdfLoadFailed: return "Không đọc được tệp .pdf đã chọn."
    case .imageLoadFailed: return "Không mở được hình ảnh bản nhạc."
    case .unzipFailed(let msg): return "Không giải nén được gói dữ liệu: \(msg)"
    case .inferenceFailed(let msg): return "Không thể phân tích bản nhạc trên máy: \(msg)"
    }
  }
}

public class HymnSheetOmrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HymnSheetOmr")

    AsyncFunction("renderPdfPages") { (uri: String, maxPages: Int) -> [[String: Any]] in
      let url = try self.resolveFileURL(uri)
      guard let pdf = PDFDocument(url: url) else {
        throw HymnSheetOmrError.pdfLoadFailed
      }

      let count = min(pdf.pageCount, max(1, maxPages))
      var results: [[String: Any]] = []

      for idx in 0..<count {
        guard let page = pdf.page(at: idx) else { continue }
        let mediaBox = page.bounds(for: .mediaBox)
        let targetWidth: CGFloat = 1500.0
        let scale = mediaBox.width > 0 ? targetWidth / mediaBox.width : 2.0
        let targetSize = CGSize(
          width: max(1, round(mediaBox.width * scale)),
          height: max(1, round(mediaBox.height * scale))
        )

        let format = UIGraphicsImageRendererFormat()
        format.scale = 1.0
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: targetSize, format: format)
        let image = renderer.image { ctx in
          UIColor.white.setFill()
          ctx.fill(CGRect(origin: .zero, size: targetSize))
          ctx.cgContext.translateBy(x: 0, y: targetSize.height)
          ctx.cgContext.scaleBy(x: scale, y: -scale)
          page.draw(with: .mediaBox, to: ctx.cgContext)
        }

        guard let jpegData = image.jpegData(compressionQuality: 0.86) else { continue }
        let base64 = jpegData.base64EncodedString()
        results.append([
          "pageNumber": idx + 1,
          "base64": base64,
          "mimeType": "image/jpeg",
          "previewUri": "data:image/jpeg;base64,\(base64)"
        ])
      }

      return results
    }

    AsyncFunction("unzipOnnxFile") { (zipUri: String, destDirUri: String) -> [String] in
      let zipUrl = try self.resolveFileURL(zipUri)
      let destUrl = try self.resolveFileURL(destDirUri)
      try FileManager.default.createDirectory(at: destUrl, withIntermediateDirectories: true)
      let data = try Data(contentsOf: zipUrl)
      return try self.extractZipEntries(data: data, to: destUrl)
    }

    AsyncFunction("runOfflineOmr") { (imageUri: String, encoderPath: String, decoderPath: String) -> [String: Any] in
      let imgUrl = try self.resolveFileURL(imageUri)
      let encUrl = try self.resolveFileURL(encoderPath)
      let decUrl = try self.resolveFileURL(decoderPath)

      guard let image = UIImage(contentsOfFile: imgUrl.path),
            let cgImage = self.normalizeUpOrientation(image).cgImage else {
        throw HymnSheetOmrError.imageLoadFailed
      }

      let imgW = cgImage.width
      let imgH = cgImage.height

      // 1. Grayscale conversion & staff system detection
      let grayPixels = self.toGrayscale(cgImage: cgImage)
      let staffBands = self.detectStaffBands(gray: grayPixels, width: imgW, height: imgH)

      // 2. Run ONNX Runtime Encoder + KV-cache Decoder per staff via C API runner
      let runner = try HymnSheetOrtRunner(encoderPath: encUrl.path, decoderPath: decUrl.path)

      var stavesOut: [[String: Any]] = []
      for band in staffBands {
        let tokens = try self.runStaffInference(
          gray: grayPixels,
          imgW: imgW,
          imgH: imgH,
          band: band,
          runner: runner
        )
        stavesOut.append([
          "yTopNorm": Double(band.yTop) / Double(max(1, imgH)),
          "yBottomNorm": Double(band.yBottom) / Double(max(1, imgH)),
          "xLeftNorm": Double(band.xLeft) / Double(max(1, imgW)),
          "xRightNorm": Double(band.xRight) / Double(max(1, imgW)),
          "tokens": tokens
        ])
      }

      // 3. On-device Vietnamese & chord text recognition via Apple Vision
      let ocrBoxes = try self.recognizeTextBoxes(cgImage: cgImage)

      return [
        "staves": stavesOut,
        "ocrBoxes": ocrBoxes,
        "imageWidth": imgW,
        "imageHeight": imgH
      ]
    }
  }

  // MARK: - Helpers

  private func resolveFileURL(_ raw: String) throws -> URL {
    if raw.hasPrefix("file://"), let url = URL(string: raw) {
      return url
    }
    if raw.hasPrefix("/") {
      return URL(fileURLWithPath: raw)
    }
    if let url = URL(string: raw), url.isFileURL {
      return url
    }
    throw HymnSheetOmrError.invalidUri(raw)
  }

  private func normalizeUpOrientation(_ image: UIImage) -> UIImage {
    if image.imageOrientation == .up { return image }
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1.0
    let renderer = UIGraphicsImageRenderer(size: image.size, format: format)
    return renderer.image { _ in
      image.draw(in: CGRect(origin: .zero, size: image.size))
    }
  }

  private func toGrayscale(cgImage: CGImage) -> [UInt8] {
    let w = cgImage.width
    let h = cgImage.height
    var bytes = [UInt8](repeating: 255, count: w * h)
    let colorSpace = CGColorSpaceCreateDeviceGray()
    bytes.withUnsafeMutableBytes { ptr in
      if let ctx = CGContext(
        data: ptr.baseAddress,
        width: w,
        height: h,
        bitsPerComponent: 8,
        bytesPerRow: w,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.none.rawValue
      ) {
        ctx.draw(cgImage, in: CGRect(x: 0, y: 0, width: w, height: h))
      }
    }
    return bytes
  }

  private struct StaffBand {
    let yTop: Int
    let yBottom: Int
    let xLeft: Int
    let xRight: Int
  }

  /// Detects horizontal 5-line staff bands via dark-pixel row projection + cluster grouping.
  private func detectStaffBands(gray: [UInt8], width: Int, height: Int) -> [StaffBand] {
    if width < 40 || height < 40 {
      return [StaffBand(yTop: 0, yBottom: height, xLeft: 0, xRight: width)]
    }

    var rowCounts = [Int](repeating: 0, count: height)
    var maxRow = 0
    for y in 0..<height {
      let rowOffset = y * width
      var dark = 0
      for x in 0..<width {
        if gray[rowOffset + x] < 175 { dark += 1 }
      }
      rowCounts[y] = dark
      if dark > maxRow { maxRow = dark }
    }

    // Rows with strong horizontal ink coverage represent staff lines
    let lineThreshold = max(Int(Double(width) * 0.28), Int(Double(maxRow) * 0.45))
    var lineCenters: [Int] = []
    var y = 0
    while y < height {
      if rowCounts[y] >= lineThreshold {
        let start = y
        while y < height && rowCounts[y] >= lineThreshold { y += 1 }
        lineCenters.append((start + y - 1) / 2)
      } else {
        y += 1
      }
    }

    // Group nearby line centers into 5-line staves
    var bands: [StaffBand] = []
    if lineCenters.count >= 5 {
      var spacings: [Int] = []
      for i in 1..<lineCenters.count {
        let d = lineCenters[i] - lineCenters[i - 1]
        if d >= 4 && d <= max(18, height / 25) {
          spacings.append(d)
        }
      }
      let sortedSpacings = spacings.sorted()
      let unitSpace = sortedSpacings.isEmpty ? max(8, height / 80) : sortedSpacings[sortedSpacings.count / 2]
      let maxGapInsideStaff = Int(Double(unitSpace) * 2.4)

      var cluster: [Int] = [lineCenters[0]]
      for i in 1..<lineCenters.count {
        if lineCenters[i] - lineCenters[i - 1] <= maxGapInsideStaff {
          cluster.append(lineCenters[i])
        } else {
          if cluster.count >= 4 {
            let pad = unitSpace * 4
            let top = max(0, cluster.first! - pad)
            let bot = min(height, cluster.last! + pad)
            bands.append(StaffBand(yTop: top, yBottom: bot, xLeft: 0, xRight: width))
          }
          cluster = [lineCenters[i]]
        }
      }
      if cluster.count >= 4 {
        let pad = unitSpace * 4
        let top = max(0, cluster.first! - pad)
        let bot = min(height, cluster.last! + pad)
        bands.append(StaffBand(yTop: top, yBottom: bot, xLeft: 0, xRight: width))
      }
    }

    if bands.isEmpty {
      // Fallback: treat the full image as a single cropped staff strip
      bands.append(StaffBand(yTop: 0, yBottom: height, xLeft: 0, xRight: width))
    }

    return Array(bands.prefix(12))
  }

  private func runStaffInference(
    gray: [UInt8],
    imgW: Int,
    imgH: Int,
    band: StaffBand,
    runner: HymnSheetOrtRunner
  ) throws -> [[String: Any]] {
    let cropW = max(16, band.xRight - band.xLeft)
    let cropH = max(16, band.yBottom - band.yTop)

    // Match liebharc/homr add_image_into_tr_omr_canvas: fixed 256 x 1280 white canvas,
    // preserving aspect ratio, left-aligned and vertically centered.
    let targetH = 256
    let targetW = 1280
    let targetRatio = Double(targetH) / Double(targetW)
    let cropRatio = Double(cropH) / Double(cropW)

    let resizedW: Int
    let resizedH: Int
    if cropRatio > targetRatio {
      resizedH = targetH
      resizedW = max(1, min(targetW, Int(Double(cropW) / Double(cropH) * Double(targetH))))
    } else {
      resizedW = targetW
      resizedH = max(1, min(targetH, Int(Double(cropH) / Double(cropW) * Double(targetW))))
    }
    let yOffset = (targetH - resizedH) / 2

    let mean: Float = 0.7931
    let std: Float = 0.1738
    let whiteNorm: Float = (1.0 - mean) / std
    var inputFloats = [Float](repeating: whiteNorm, count: targetH * targetW)

    // Bilinear resize from cropped staff region into (0, yOffset, resizedW, resizedH)
    let scaleX = Double(cropW - 1) / Double(max(1, resizedW - 1))
    let scaleY = Double(cropH - 1) / Double(max(1, resizedH - 1))

    for dy in 0..<resizedH {
      let srcY = Double(band.yTop) + Double(dy) * scaleY
      let y0 = min(imgH - 1, max(0, Int(floor(srcY))))
      let y1 = min(imgH - 1, y0 + 1)
      let wy = Float(srcY - Double(y0))
      let row0 = y0 * imgW
      let row1 = y1 * imgW
      let dstRow = (yOffset + dy) * targetW

      for dx in 0..<resizedW {
        let srcX = Double(band.xLeft) + Double(dx) * scaleX
        let x0 = min(imgW - 1, max(0, Int(floor(srcX))))
        let x1 = min(imgW - 1, x0 + 1)
        let wx = Float(srcX - Double(x0))

        let p00 = Float(gray[row0 + x0])
        let p10 = Float(gray[row0 + x1])
        let p01 = Float(gray[row1 + x0])
        let p11 = Float(gray[row1 + x1])

        let top = p00 + (p10 - p00) * wx
        let bot = p01 + (p11 - p01) * wx
        let val = top + (bot - top) * wy
        inputFloats[dstRow + dx] = (val / 255.0 - mean) / std
      }
    }

    let rawTokens: [[String: NSNumber]] = try inputFloats.withUnsafeBufferPointer { buf in
      guard let base = buf.baseAddress else {
        throw HymnSheetOmrError.inferenceFailed("Dữ liệu khuông nhạc trống.")
      }
      return try runner.runStaff(withInputFloats: base, height: targetH, width: targetW)
    }

    // Re-normalize horizontal attention coordinates from padded 1280 width back to staff width
    let usedWidthRatio = max(0.05, Double(resizedW) / Double(targetW))
    return rawTokens.map { tok in
      let rawX = tok["xNorm"]?.doubleValue ?? 0.0
      let adjX = min(1.0, max(0.0, rawX / usedWidthRatio))
      return [
        "rhythmId": tok["rhythmId"]?.intValue ?? 0,
        "pitchId": tok["pitchId"]?.intValue ?? 0,
        "liftId": tok["liftId"]?.intValue ?? 0,
        "positionId": tok["positionId"]?.intValue ?? 0,
        "slurId": tok["slurId"]?.intValue ?? 0,
        "xNorm": adjX
      ]
    }
  }

  // MARK: - Apple Vision OCR (Vietnamese + Chords)

  private func recognizeTextBoxes(cgImage: CGImage) throws -> [[String: Any]] {
    var boxes: [[String: Any]] = []
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["vi-VN", "en-US"]
    request.usesLanguageCorrection = true

    let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
    try handler.perform([request])

    for observation in request.results ?? [] {
      guard let candidate = observation.topCandidates(1).first else { continue }
      let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
      if text.isEmpty { continue }
      let bbox = observation.boundingBox
      // Vision uses bottom-left origin; convert Y to top-left normalized (0..1)
      let yCenter = 1.0 - (bbox.origin.y + bbox.size.height / 2.0)
      let xCenter = bbox.origin.x + bbox.size.width / 2.0
      boxes.append([
        "text": text,
        "xCenterNorm": Double(xCenter),
        "yCenterNorm": Double(yCenter),
        "widthNorm": Double(bbox.size.width),
        "heightNorm": Double(bbox.size.height)
      ])
    }

    return boxes
  }

  // MARK: - Minimal Pure-Swift ZIP Extractor (Stored + Deflate via Apple Compression)

  private func extractZipEntries(data: Data, to destDir: URL) throws -> [String] {
    var extracted: [String] = []
    let bytes = [UInt8](data)
    let total = bytes.count

    func readUInt16(_ offset: Int) -> Int {
      return Int(bytes[offset]) | (Int(bytes[offset + 1]) << 8)
    }
    func readUInt32(_ offset: Int) -> Int {
      return Int(bytes[offset])
        | (Int(bytes[offset + 1]) << 8)
        | (Int(bytes[offset + 2]) << 16)
        | (Int(bytes[offset + 3]) << 24)
    }

    // Locate End of Central Directory (signature 0x06054b50)
    var eocd = -1
    let minSearch = max(0, total - 65557)
    var pos = total - 22
    while pos >= minSearch {
      if bytes[pos] == 0x50 && bytes[pos + 1] == 0x4b && bytes[pos + 2] == 0x05 && bytes[pos + 3] == 0x06 {
        eocd = pos
        break
      }
      pos -= 1
    }
    guard eocd >= 0 else {
      throw HymnSheetOmrError.unzipFailed("Tệp nén không hợp lệ.")
    }

    let cdEntries = readUInt16(eocd + 10)
    var cdOffset = readUInt32(eocd + 16)

    for _ in 0..<cdEntries {
      guard cdOffset + 46 <= total,
            bytes[cdOffset] == 0x50 && bytes[cdOffset + 1] == 0x4b && bytes[cdOffset + 2] == 0x01 && bytes[cdOffset + 3] == 0x02 else {
        break
      }
      let method = readUInt16(cdOffset + 10)
      let compSize = readUInt32(cdOffset + 20)
      let uncompSize = readUInt32(cdOffset + 24)
      let nameLen = readUInt16(cdOffset + 28)
      let extraLen = readUInt16(cdOffset + 30)
      let commentLen = readUInt16(cdOffset + 32)
      let localHeaderOffset = readUInt32(cdOffset + 42)

      let nameStart = cdOffset + 46
      let entryName = String(bytes: bytes[nameStart..<(nameStart + nameLen)], encoding: .utf8) ?? ""
      cdOffset = nameStart + nameLen + extraLen + commentLen

      if entryName.hasSuffix("/") || entryName.isEmpty { continue }
      let fileName = (entryName as NSString).lastPathComponent
      guard localHeaderOffset + 30 <= total else { continue }
      let localNameLen = readUInt16(localHeaderOffset + 26)
      let localExtraLen = readUInt16(localHeaderOffset + 28)
      let dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
      guard dataStart + compSize <= total else { continue }

      let outUrl = destDir.appendingPathComponent(fileName)
      if method == 0 {
        let slice = Data(bytes[dataStart..<(dataStart + compSize)])
        try slice.write(to: outUrl, options: .atomic)
        extracted.append(outUrl.path)
      } else if method == 8 {
        var outBuffer = [UInt8](repeating: 0, count: max(1, uncompSize))
        let decodedSize = bytes.withUnsafeBufferPointer { srcBuf -> Int in
          outBuffer.withUnsafeMutableBufferPointer { dstBuf -> Int in
            compression_decode_buffer(
              dstBuf.baseAddress!,
              dstBuf.count,
              srcBuf.baseAddress!.advanced(by: dataStart),
              compSize,
              nil,
              COMPRESSION_ZLIB
            )
          }
        }
        guard decodedSize > 0 else {
          throw HymnSheetOmrError.unzipFailed("Lỗi giải nén \(fileName).")
        }
        try Data(outBuffer.prefix(decodedSize)).write(to: outUrl, options: .atomic)
        extracted.append(outUrl.path)
      }
    }

    return extracted
  }
}
