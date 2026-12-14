import Compression
import CoreGraphics
import ExpoModulesCore
import Foundation
import PDFKit
import UIKit
import Vision
import onnxruntime_objc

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
  private var cachedEnv: ORTEnv?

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

      // 2. Run ONNX Runtime Encoder + KV-cache Decoder per staff
      let env: ORTEnv
      if let existing = self.cachedEnv {
        env = existing
      } else {
        env = try ORTEnv(loggingLevel: .warning)
        self.cachedEnv = env
      }

      let encOptions = try ORTSessionOptions()
      try encOptions.setIntraOpNumThreads(2)
      let decOptions = try ORTSessionOptions()
      try decOptions.setIntraOpNumThreads(2)

      let encoder = try ORTSession(env: env, modelPath: encUrl.path, sessionOptions: encOptions)
      let decoder = try ORTSession(env: env, modelPath: decUrl.path, sessionOptions: decOptions)

      var stavesOut: [[String: Any]] = []
      for band in staffBands {
        let tokens = try self.runStaffInference(
          gray: grayPixels,
          imgW: imgW,
          imgH: imgH,
          band: band,
          encoder: encoder,
          decoder: decoder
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

    return Array(bands.prefix(10))
  }

  private func runStaffInference(
    gray: [UInt8],
    imgW: Int,
    imgH: Int,
    band: StaffBand,
    encoder: ORTSession,
    decoder: ORTSession
  ) throws -> [[String: Any]] {
    let cropW = max(16, band.xRight - band.xLeft)
    let cropH = max(16, band.yBottom - band.yTop)

    // Resize staff strip to height = 128, width multiple of 16 (<= 1280) matching homr Encoder
    let targetH = 128
    let rawTargetW = Int(round(Double(cropW) * Double(targetH) / Double(cropH)))
    let clampedW = min(1280, max(64, ((rawTargetW + 15) / 16) * 16))

    var inputFloats = [Float](repeating: 0, count: targetH * clampedW)
    let mean: Float = 0.7931
    let std: Float = 0.1738

    for dy in 0..<targetH {
      let sy = min(imgH - 1, band.yTop + (dy * cropH) / targetH)
      let rowOffset = sy * imgW
      for dx in 0..<clampedW {
        let sx = min(imgW - 1, band.xLeft + (dx * cropW) / clampedW)
        let norm = (Float(gray[rowOffset + sx]) / 255.0 - mean) / std
        inputFloats[dy * clampedW + dx] = norm
      }
    }

    let inputData = inputFloats.withUnsafeBytes { NSMutableData(bytes: $0.baseAddress!, length: $0.count) }
    let encInput = try ORTValue(
      tensorData: inputData,
      elementType: .float,
      shape: [1, 1, NSNumber(value: targetH), NSNumber(value: clampedW)]
    )

    let encOutputs = try encoder.run(
      withInputs: ["input": encInput],
      outputNames: Set(["output"]),
      runOptions: nil
    )
    guard let contextVal = encOutputs["output"] else {
      throw HymnSheetOmrError.inferenceFailed("Không có kết quả từ bộ mã hóa khuông nhạc.")
    }

    let contextInfo = try contextVal.tensorTypeAndShapeInfo()
    let contextShape = contextInfo.shape.map { $0.intValue }
    let seqVisual = contextShape.count >= 2 ? contextShape[1] : 1
    let hiddenDim = contextShape.count >= 3 ? contextShape[2] : 512

    // Reduced single-token context for step > 0
    let contextData = try contextVal.tensorData() as Data
    let sliceByteCount = min(contextData.count, hiddenDim * MemoryLayout<Float>.size)
    let reducedContextData = NSMutableData(data: contextData.prefix(sliceByteCount))
    let reducedContextVal = try ORTValue(
      tensorData: reducedContextData,
      elementType: .float,
      shape: [1, 1, NSNumber(value: hiddenDim)]
    )

    // Initialize 32 empty KV-cache tensors: shape [1, 8, 0, 64]
    let numCaches = 32
    var caches: [ORTValue] = []
    for _ in 0..<numCaches {
      let emptyData = NSMutableData(length: 0)!
      caches.append(try ORTValue(tensorData: emptyData, elementType: .float, shape: [1, 8, 0, 64]))
    }

    let baseOutputNames = [
      "out_rhythms", "out_pitchs", "out_lifts",
      "out_positions", "out_articulations", "out_slurs", "attention"
    ]
    let cacheOutputNames = (0..<numCaches).map { "cache_out\($0)" }
    let allOutputNames = Set(baseOutputNames + cacheOutputNames)

    var rhythmTok: Int64 = 1 // BOS
    var pitchTok: Int64 = 0
    var liftTok: Int64 = 0
    var artTok: Int64 = 0
    var slurTok: Int64 = 0

    let eosToken: Int64 = 2
    let maxSteps = 260
    var decoded: [[String: Any]] = []

    for step in 0..<maxSteps {
      var inputs: [String: ORTValue] = [
        "rhythms": try self.makeInt64Tensor([rhythmTok], shape: [1, 1]),
        "pitchs": try self.makeInt64Tensor([pitchTok], shape: [1, 1]),
        "lifts": try self.makeInt64Tensor([liftTok], shape: [1, 1]),
        "articulations": try self.makeInt64Tensor([artTok], shape: [1, 1]),
        "slurs": try self.makeInt64Tensor([slurTok], shape: [1, 1]),
        "context": step == 0 ? contextVal : reducedContextVal,
        "cache_len": try self.makeInt64Tensor([Int64(step)], shape: [1])
      ]
      for i in 0..<numCaches {
        inputs["cache_in\(i)"] = caches[i]
      }

      let out = try decoder.run(withInputs: inputs, outputNames: allOutputNames, runOptions: nil)
      for i in 0..<numCaches {
        if let nextCache = out["cache_out\(i)"] {
          caches[i] = nextCache
        }
      }

      let nextRhythm = try self.argmaxLastFloat(out["out_rhythms"])
      if nextRhythm == eosToken { break }

      let nextPitch = try self.argmaxLastFloat(out["out_pitchs"])
      let nextLift = try self.argmaxLastFloat(out["out_lifts"])
      let nextPos = try self.argmaxLastFloat(out["out_positions"])
      let nextArt = try self.argmaxLastFloat(out["out_articulations"])
      let nextSlur = try self.argmaxLastFloat(out["out_slurs"])
      let xNorm = self.estimateAttentionX(out["attention"], visualTokens: seqVisual, widthPatches: clampedW / 16)

      decoded.append([
        "rhythmId": Int(nextRhythm),
        "pitchId": Int(nextPitch),
        "liftId": Int(nextLift),
        "positionId": Int(nextPos),
        "slurId": Int(nextSlur),
        "xNorm": xNorm
      ])

      rhythmTok = nextRhythm
      pitchTok = nextPitch
      liftTok = nextLift
      artTok = nextArt
      slurTok = nextSlur
    }

    return decoded
  }

  private func makeInt64Tensor(_ values: [Int64], shape: [NSNumber]) throws -> ORTValue {
    let data = values.withUnsafeBytes { NSMutableData(bytes: $0.baseAddress!, length: $0.count) }
    return try ORTValue(tensorData: data, elementType: .int64, shape: shape)
  }

  private func argmaxLastFloat(_ value: ORTValue?) throws -> Int64 {
    guard let value = value else { return 0 }
    let data = try value.tensorData() as Data
    let count = data.count / MemoryLayout<Float>.size
    if count <= 0 { return 0 }
    return data.withUnsafeBytes { rawBuf -> Int64 in
      let floats = rawBuf.bindMemory(to: Float.self)
      var bestIdx = 0
      var bestVal = floats[0]
      for i in 1..<count {
        if floats[i] > bestVal {
          bestVal = floats[i]
          bestIdx = i
        }
      }
      return Int64(bestIdx)
    }
  }

  private func estimateAttentionX(_ value: ORTValue?, visualTokens: Int, widthPatches: Int) -> Double {
    guard let value = value, widthPatches > 0, visualTokens > 0 else { return 0.0 }
    guard let data = try? value.tensorData() as Data else { return 0.0 }
    let count = data.count / MemoryLayout<Float>.size
    if count < widthPatches { return 0.0 }

    return data.withUnsafeBytes { rawBuf -> Double in
      let floats = rawBuf.bindMemory(to: Float.self)
      let start = max(0, count - visualTokens)
      let len = count - start
      var weightedSum = 0.0
      var totalWeight = 0.0
      for i in 0..<len {
        let w = max(0.0, Double(floats[start + i]))
        let col = i % widthPatches
        weightedSum += w * (Double(col) + 0.5) / Double(widthPatches)
        totalWeight += w
      }
      return totalWeight > 0 ? min(1.0, max(0.0, weightedSum / totalWeight)) : 0.0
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
