package expo.modules.receiptocr

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * On-device text recognition with Google ML Kit. The model ships inside the app (bundled), so it works
 * offline from the first launch. Returns each line with its box in image pixels, top to bottom.
 */
class ReceiptOcrModule : Module() {
  private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

  override fun definition() = ModuleDefinition {
    Name("ReceiptOcr")

    AsyncFunction("recognize") { uri: String, promise: Promise ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val image = try {
        // Handles file:// and content:// (gallery, share sheet).
        InputImage.fromFilePath(context, Uri.parse(if (uri.contains("://")) uri else "file://$uri"))
      } catch (e: Exception) {
        null
      }
      if (image == null) {
        promise.reject("ERR_OCR_IMAGE", "Could not open the image", null)
      } else {
        recognizer.process(image)
          .addOnSuccessListener { result ->
            val lines = result.textBlocks
              .flatMap { it.lines }
              .mapNotNull { line ->
                val box = line.boundingBox ?: return@mapNotNull null
                mapOf(
                  "text" to line.text,
                  "top" to box.top.toDouble(),
                  "left" to box.left.toDouble(),
                  "width" to box.width().toDouble(),
                  "height" to box.height().toDouble(),
                )
              }
              .sortedBy { it["top"] as Double }
            promise.resolve(mapOf("width" to image.width.toDouble(), "height" to image.height.toDouble(), "lines" to lines))
          }
          .addOnFailureListener { e -> promise.reject("ERR_OCR", e.message ?: "Text recognition failed", e) }
      }
    }

    OnDestroy { recognizer.close() }
  }
}
