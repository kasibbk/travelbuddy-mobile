import { useState } from "react";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { ArrowLeft, FilePlus2, FileText, Film, ImagePlus, Music2, Send, X } from "lucide-react-native";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../components/app-text";
import { EmptyState } from "../../components/empty-state";
import { BlogMentionComposer } from "../../components/blog-mention-composer";
import { PageShell } from "../../components/page-shell";
import { colors } from "../../components/theme";
import { useAuth } from "../../components/auth-provider";
import { BlogMentionInput, createBlogPost, getAttachmentKind, ImageUploadAsset, MAX_MESSAGE_ATTACHMENT_SIZE_BYTES } from "../../lib/app-data";

type DraftMedia = ImageUploadAsset & { id: string };

function formatSize(bytes: number | null | undefined): string {
  if (bytes == null) return "File";
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getErrorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") return cause.message;
  return "Could not create this post.";
}

export default function NewBlogPostScreen() {
  const router = useRouter();
  const { ready, userId } = useAuth();
  const [body, setBody] = useState("");
  const [media, setMedia] = useState<DraftMedia[]>([]);
  const [mentions, setMentions] = useState<BlogMentionInput[]>([]);
  const [picking, setPicking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function addMedia(assets: ImageUploadAsset[]) {
    const oversized = assets.find((asset) => asset.fileSize != null && asset.fileSize > MAX_MESSAGE_ATTACHMENT_SIZE_BYTES);
    if (oversized) {
      setError(`${oversized.fileName ?? "A selected file"} is larger than 20 MB.`);
      return;
    }
    setMedia((current) => [...current, ...assets.map((asset) => ({
      ...asset,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    }))]);
    setError("");
  }

  async function pickPhotosAndVideos() {
    if (picking || submitting) return;
    setPicking(true);
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"],
        allowsMultipleSelection: true,
        quality: 0.8,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled) return;
      addMedia(result.assets.map((asset) => {
        const mimeType = asset.mimeType ?? (asset.type === "video" ? "video/mp4" : "image/jpeg");
        const extension = mimeType === "video/quicktime" ? "mov" : asset.type === "video" ? "mp4" : "jpg";
        return {
          uri: asset.uri,
          mimeType,
          fileName: asset.fileName ?? `${asset.type === "video" ? "Video" : "Image"}.${extension}`,
          fileSize: asset.fileSize,
        };
      }));
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setPicking(false);
    }
  }

  async function pickDocuments() {
    if (picking || submitting) return;
    setPicking(true);
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (result.canceled) return;
      addMedia(result.assets.map((asset) => ({
        uri: asset.uri,
        mimeType: asset.mimeType,
        fileName: asset.name,
        fileSize: asset.size,
      })));
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setPicking(false);
    }
  }

  async function publishPost() {
    if (!userId || submitting || (!body.trim() && media.length === 0)) return;
    setSubmitting(true);
    setError("");
    try {
      const postId = await createBlogPost(userId, body, media, mentions);
      router.replace({ pathname: "/blog/[id]", params: { id: postId } });
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  }

  return <PageShell showFloatingActions>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to blog" onPress={() => router.back()} style={styles.backButton}>
        <ArrowLeft color={colors.ink} size={19} />
      </Pressable>
      <View style={styles.headerCopy}>
        <Text style={styles.title}>New post</Text>
        <Text style={styles.subtitle}>Share a moment from the road</Text>
      </View>
    </View>
    {!ready ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
      : !userId ? <EmptyState icon={FileText} title="Sign in to post" description="Sign in to share a post with the community." />
        : <>
          <View style={styles.composer}>
            <BlogMentionComposer
              value={body}
              onChangeText={(value) => { setBody(value); setError(""); }}
              mentions={mentions}
              onMentionsChange={setMentions}
              placeholder="What would you like to share?"
              maxLength={5000}
              editable={!submitting}
              inputStyle={styles.bodyInput}
            />
            <Text style={styles.characterCount}>{body.length} / 5000</Text>
          </View>
          <View style={styles.mediaHeader}>
            <View>
              <Text style={styles.mediaTitle}>Add media</Text>
              <Text style={styles.mediaSubtitle}>Photos, videos, audio and documents up to 20 MB each</Text>
            </View>
            <Text style={styles.mediaCount}>{media.length}</Text>
          </View>
          <View style={styles.pickerActions}>
            <Pressable accessibilityRole="button" disabled={picking || submitting} onPress={() => void pickPhotosAndVideos()} style={styles.pickerButton}>
              {picking ? <ActivityIndicator size="small" color={colors.forest} /> : <ImagePlus color={colors.forest} size={17} />}
              <Text style={styles.pickerText}>Photos & videos</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={picking || submitting} onPress={() => void pickDocuments()} style={styles.pickerButton}>
              <FilePlus2 color={colors.forest} size={17} />
              <Text style={styles.pickerText}>Audio & files</Text>
            </Pressable>
          </View>
          {media.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaList}>
            {media.map((asset) => {
              const kind = getAttachmentKind(asset.mimeType, asset.fileName);
              return <View key={asset.id} style={styles.mediaItem}>
                {kind === "image" ? <Image source={{ uri: asset.uri }} resizeMode="cover" style={styles.mediaPreview} />
                  : <View style={styles.mediaPlaceholder}>
                    {kind === "video" ? <Film color={colors.forest} size={21} />
                      : kind === "audio" ? <Music2 color={colors.forest} size={21} />
                        : <FileText color={colors.forest} size={21} />}
                  </View>}
                <Text numberOfLines={1} style={styles.mediaName}>{asset.fileName ?? "Media"}</Text>
                <Text style={styles.mediaSize}>{formatSize(asset.fileSize)}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${asset.fileName ?? "media"}`}
                  disabled={submitting}
                  onPress={() => setMedia((current) => current.filter((item) => item.id !== asset.id))}
                  style={styles.removeMedia}
                >
                  <X color={colors.surface} size={13} />
                </Pressable>
              </View>;
            })}
          </ScrollView>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Pressable
            accessibilityRole="button"
            disabled={!body.trim() && media.length === 0 || submitting || picking}
            onPress={() => void publishPost()}
            style={[styles.publishButton, ((!body.trim() && media.length === 0) || submitting || picking) && styles.publishDisabled]}
          >
            {submitting ? <ActivityIndicator size="small" color={colors.surface} /> : <Send color={colors.surface} size={16} />}
            <Text style={styles.publishText}>{submitting ? "Publishing..." : "Publish post"}</Text>
          </Pressable>
        </>}
  </PageShell>;
}

const styles = StyleSheet.create({
  header: { minHeight: 64, paddingHorizontal: 16, paddingTop: 9, paddingBottom: 10, flexDirection: "row", alignItems: "center", gap: 11 },
  backButton: { width: 36, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 19, backgroundColor: colors.surface },
  headerCopy: { gap: 3 },
  title: { color: colors.ink, fontSize: 16, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 9 },
  loader: { marginTop: 28 },
  composer: { marginHorizontal: 16, padding: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.surface },
  bodyInput: { minHeight: 126, padding: 0, color: colors.ink, fontSize: 11, lineHeight: 17, textAlignVertical: "top" },
  characterCount: { alignSelf: "flex-end", color: colors.subtle, fontSize: 8 },
  mediaHeader: { marginTop: 22, marginHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  mediaTitle: { color: colors.ink, fontSize: 11, fontWeight: "800" },
  mediaSubtitle: { marginTop: 4, color: colors.muted, fontSize: 8 },
  mediaCount: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  pickerActions: { marginTop: 10, marginHorizontal: 16, flexDirection: "row", gap: 8 },
  pickerButton: { minHeight: 39, flex: 1, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  pickerText: { color: colors.forest, fontSize: 8, fontWeight: "700" },
  mediaList: { gap: 9, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 4 },
  mediaItem: { position: "relative", width: 88, alignItems: "center" },
  mediaPreview: { width: 88, height: 78, borderRadius: 11, backgroundColor: colors.track },
  mediaPlaceholder: { width: 88, height: 78, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  mediaName: { width: 84, marginTop: 5, color: colors.ink, fontSize: 7, textAlign: "center" },
  mediaSize: { color: colors.muted, fontSize: 7 },
  removeMedia: { position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(25, 45, 40, 0.78)" },
  error: { marginHorizontal: 18, marginTop: 12, color: colors.danger, fontSize: 9 },
  publishButton: { minHeight: 44, marginHorizontal: 16, marginTop: 22, paddingHorizontal: 15, borderRadius: 15, backgroundColor: colors.forest, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  publishDisabled: { opacity: 0.45 },
  publishText: { color: colors.surface, fontSize: 10, fontWeight: "800" },
});
