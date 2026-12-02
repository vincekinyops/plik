import { registerWebModule, NativeModule } from 'expo';

// No OCR on the web; the app is phone-only.
class ReceiptOcrModule extends NativeModule<{}> {
  async recognize(): Promise<never> {
    throw new Error('Reading receipts needs the phone app.');
  }
}

export default registerWebModule(ReceiptOcrModule, 'ReceiptOcrModule');
