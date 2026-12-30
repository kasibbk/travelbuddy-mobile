import { createElement } from "react";
import { Linking, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { AppText as Text } from "./app-text";
import { colors } from "./theme";

export type PdfViewerProps = {
  uri: string;
  style?: StyleProp<ViewStyle>;
  onError?: (message: string) => void;
};

export function PdfViewer({ uri, style, onError }: PdfViewerProps) {
  return (
    <View style={[styles.container, style]}>
      {createElement("iframe", {
        src: uri,
        title: "PDF document",
        style: { width: "100%", height: "100%", border: 0, flex: 1 },
      })}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Open PDF in a new tab"
        onPress={() => {
          void Linking.openURL(uri).catch((cause: unknown) => {
            onError?.(cause instanceof Error ? cause.message : "Could not open this PDF.");
          });
        }}
        style={styles.openLink}
      >
        <Text style={styles.openLinkText}>Open PDF in new tab</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  openLink: {
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  openLinkText: { color: colors.forest, fontSize: 10, fontWeight: "700" },
});
