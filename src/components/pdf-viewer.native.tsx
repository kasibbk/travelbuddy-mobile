import Pdf from "react-native-pdf";
import type { StyleProp, ViewStyle } from "react-native";

export type PdfViewerProps = {
  uri: string;
  style?: StyleProp<ViewStyle>;
  onError?: (message: string) => void;
};

export function PdfViewer({ uri, style, onError }: PdfViewerProps) {
  return (
    <Pdf
      source={{ uri, cache: true }}
      style={style}
      trustAllCerts={false}
      onError={(cause) => onError?.(cause.message || "Could not display this PDF.")}
    />
  );
}
