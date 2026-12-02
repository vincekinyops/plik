import { NativeModule, requireNativeModule } from 'expo';

export interface OcrLine {
  text: string;
  /** Box in image pixels. */
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface OcrResult {
  width: number;
  height: number;
  /** Top to bottom. */
  lines: OcrLine[];
}

declare class ReceiptOcrModule extends NativeModule<{}> {
  /** Reads the text in a local image (file:// or, on Android, content://). Vision on iOS, ML Kit on Android. */
  recognize(uri: string): Promise<OcrResult>;
}

export default requireNativeModule<ReceiptOcrModule>('ReceiptOcr');
