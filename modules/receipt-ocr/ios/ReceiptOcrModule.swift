import ExpoModulesCore
import UIKit
import Vision

/// On-device text recognition with Apple's Vision framework (built into iOS, nothing to download).
/// Returns each line with its box in image pixels, top to bottom, so JS can find the big amount.
public class ReceiptOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReceiptOcr")

    // Runs on a background queue (Expo's default for AsyncFunction).
    AsyncFunction("recognize") { (uri: String) throws -> [String: Any] in
      let url = uri.contains("://") ? URL(string: uri) : URL(fileURLWithPath: uri)
      guard let url, let data = try? Data(contentsOf: url), let image = UIImage(data: data), let cg = image.cgImage else {
        throw OcrException("Could not open the image")
      }

      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      // Keep numbers and masked names as printed; correction "fixes" refs into words.
      request.usesLanguageCorrection = false
      request.recognitionLanguages = ["en-US"]

      let handler = VNImageRequestHandler(cgImage: cg, orientation: Self.orientation(image.imageOrientation), options: [:])
      try handler.perform([request])

      let width = CGFloat(cg.width)
      let height = CGFloat(cg.height)
      let lines: [[String: Any]] = (request.results ?? []).compactMap { obs in
        guard let text = obs.topCandidates(1).first?.string else { return nil }
        // Vision boxes are 0…1 with the origin at the bottom left.
        let box = obs.boundingBox
        return [
          "text": text,
          "top": Double((1 - box.maxY) * height),
          "left": Double(box.minX * width),
          "width": Double(box.width * width),
          "height": Double(box.height * height),
        ]
      }
      .sorted { ($0["top"] as! Double) < ($1["top"] as! Double) }

      return ["width": Double(width), "height": Double(height), "lines": lines]
    }
  }

  private static func orientation(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch o {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}

final class OcrException: GenericException<String> {
  override var reason: String { param }
}
