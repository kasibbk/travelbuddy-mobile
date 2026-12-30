import { useEffect, useState } from "react";
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from "expo-audio";
import { VideoView, useVideoPlayer } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BookOpen, FileText, Music2, Pause, Play, X } from "lucide-react-native";
import Pdf from "react-native-pdf";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { AppText as Text } from "./app-text";
import { useAuth } from "./auth-provider";
import { Avatar } from "./avatar";
import { BlogMentionText } from "./blog-mention-text";
import { colors } from "./theme";
import { BlogPostData, BlogPostMediaData, getImagePublicUrl, refreshBlogPostMedia } from "../lib/app-data";
import { useAppRouter } from "../lib/navigation";

type Props = {
  post: BlogPostData;
  onPress?: () => void;
  full?: boolean;
};

function isPdf(media: BlogPostMediaData): boolean {
  return media.mimeType === "application/pdf" || /\.pdf$/i.test(media.fileName);
}

function isTextDocument(media: BlogPostMediaData): boolean {
  return media.mimeType.startsWith("text/")
    || /\.(txt|csv|md|json|xml|html|htm|log)$/i.test(media.fileName);
}

function MediaTile({ media, overflow, onPress, single }: {
  media: BlogPostMediaData;
  overflow: number;
  onPress: () => void;
  single: boolean;
}) {
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={overflow ? `View all media, ${overflow} more` : `View ${media.fileName}`}
    onPress={onPress}
    style={[styles.tile, single && styles.singleTile, overflow > 0 && styles.tileOverflow]}
  >
    {media.kind === "image"
      ? <Image source={{ uri: media.signedUrl }} resizeMode="cover" style={styles.tileImage} />
      : <View style={styles.tilePlaceholder}>
        {media.kind === "video" ? <Play color={colors.forest} size={23} fill={colors.forest} />
          : media.kind === "audio" ? <Music2 color={colors.forest} size={23} />
            : <FileText color={colors.forest} size={23} />}
        <Text numberOfLines={1} style={styles.tileFileName}>{media.fileName}</Text>
      </View>}
    {overflow > 0 && <View pointerEvents="none" style={styles.overflowLayer}><Text style={styles.overflowText}>+{overflow}</Text></View>}
  </Pressable>;
}

function VideoMedia({ uri, width, height }: { uri: string; width: number; height: number }) {
  const player = useVideoPlayer(uri);
  return <VideoView style={{ width, height }} player={player} nativeControls fullscreenOptions={{ enable: true }} contentFit="contain" />;
}

function AudioMedia({ media }: { media: BlogPostMediaData }) {
  const player = useAudioPlayer(media.signedUrl, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const [error, setError] = useState("");

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not configure audio playback."));
  }, []);

  const duration = Number.isFinite(status.duration) ? Math.max(0, Math.floor(status.duration)) : 0;
  const currentTime = Number.isFinite(status.currentTime) ? Math.max(0, Math.floor(status.currentTime)) : 0;
  const timeLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const seek = (delta: number) => {
    void player.seekTo(Math.min(status.duration || 0, Math.max(0, status.currentTime + delta)))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not seek in this audio file."));
  };

  return <View style={styles.audioViewer}>
    <View style={styles.audioIcon}><Music2 color={colors.forest} size={28} /></View>
    <Text numberOfLines={2} style={styles.audioTitle}>{media.fileName}</Text>
    <View style={styles.audioControls}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back 15 seconds" onPress={() => seek(-15)} style={styles.audioSkip}><Text style={styles.audioSkipText}>-15</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? "Pause audio" : "Play audio"} onPress={() => status.playing ? player.pause() : player.play()} style={styles.audioPlay}>
        {status.playing ? <Pause color={colors.surface} size={20} fill={colors.surface} /> : <Play color={colors.surface} size={20} fill={colors.surface} />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Forward 15 seconds" onPress={() => seek(15)} style={styles.audioSkip}><Text style={styles.audioSkipText}>+15</Text></Pressable>
    </View>
    <View style={styles.audioTrack}><View style={[styles.audioProgress, { width: `${status.duration ? Math.min(100, status.currentTime / status.duration * 100) : 0}%` }]} /></View>
    <View style={styles.audioTimes}><Text style={styles.audioTime}>{timeLabel(currentTime)}</Text><Text style={styles.audioTime}>{timeLabel(duration)}</Text></View>
    {!!error && <Text accessibilityRole="alert" style={styles.viewerError}>{error}</Text>}
  </View>;
}

function TextMedia({ media, width, height }: { media: BlogPostMediaData; width: number; height: number }) {
  const [content, setContent] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(media.signedUrl)
      .then((response) => {
        if (!response.ok) throw new Error("Could not read this document.");
        return response.text();
      })
      .then((text) => { if (active) setContent(text); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not read this document."); });
    return () => { active = false; };
  }, [media]);

  return <ScrollView style={{ width, height }} contentContainerStyle={styles.textDocument}>
    {error ? <Text style={styles.viewerError}>{error}</Text> : <Text selectable style={styles.documentText}>{content}</Text>}
  </ScrollView>;
}

function PdfMedia({ media, width, height }: { media: BlogPostMediaData; width: number; height: number }) {
  const [error, setError] = useState("");
  return error
    ? <View style={[styles.unsupported, { width, height }]}><Text accessibilityRole="alert" style={styles.viewerError}>{error}</Text></View>
    : <Pdf
      source={{ uri: media.signedUrl, cache: true }}
      style={{ width, height }}
      trustAllCerts={false}
      onError={(cause) => setError(cause.message || "Could not display this PDF.")}
    />;
}

function ActiveMedia({ media, width, height }: { media: BlogPostMediaData; width: number; height: number }) {
  if (media.kind === "image") return <Image source={{ uri: media.signedUrl }} resizeMode="contain" style={{ width, height }} />;
  if (media.kind === "video") return <VideoMedia uri={media.signedUrl} width={width} height={height} />;
  if (media.kind === "audio") return <AudioMedia media={media} />;
  if (isPdf(media)) return <PdfMedia media={media} width={width} height={height} />;
  if (isTextDocument(media)) return <TextMedia media={media} width={width} height={height} />;
  return <UnsupportedMedia media={media} width={width} height={height} />;
}

function UnsupportedMedia({ media, width, height }: { media: BlogPostMediaData; width: number; height: number }) {
  const [error, setError] = useState("");
  return <View style={[styles.unsupported, { width, height }]}>
    <FileText color={colors.paleGreen} size={38} />
    <Text style={styles.unsupportedTitle}>{media.fileName}</Text>
    <Text style={styles.unsupportedCopy}>Preview is not available for this file type.</Text>
    <Pressable accessibilityRole="button" onPress={() => {
      void Linking.openURL(media.signedUrl).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not open this file."));
    }} style={styles.openFileButton}>
      <Text style={styles.openFileText}>Open file</Text>
    </Pressable>
    {!!error && <Text accessibilityRole="alert" style={styles.viewerError}>{error}</Text>}
  </View>;
}

function CarouselPage({ media, active, width, height }: {
  media: BlogPostMediaData;
  active: boolean;
  width: number;
  height: number;
}) {
  return <View style={[styles.carouselPage, { width, height }]}>
    {active && <ActiveMedia media={media} width={width} height={height} />}
  </View>;
}

export function BlogMediaCarousel({ media, initialIndex, visible, onClose }: {
  media: BlogPostMediaData[];
  initialIndex: number;
  visible: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [freshMedia, setFreshMedia] = useState<BlogPostMediaData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const stageHeight = height - insets.top - insets.bottom - 58;

  useEffect(() => {
    let active = true;
    refreshBlogPostMedia(media)
      .then((items) => { if (active) setFreshMedia(items); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load media."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [media]);

  return <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.carousel}>
      <View style={[styles.carouselHeader, { paddingTop: Math.max(8, insets.top + 6) }]}>
        <Text numberOfLines={1} style={styles.carouselTitle}>{media[currentIndex]?.fileName ?? "Media"}</Text>
        <Text style={styles.carouselCount}>{currentIndex + 1} / {media.length}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close media viewer" onPress={onClose} style={styles.closeButton}><X color={colors.ink} size={20} /></Pressable>
      </View>
      {loading ? <ActivityIndicator color={colors.leaf} style={styles.mediaLoader} />
        : error ? <View style={[styles.mediaError, { height: stageHeight }]}><Text accessibilityRole="alert" style={styles.viewerError}>{error}</Text></View>
          : <FlatList
            key={`${initialIndex}-${visible}`}
            data={freshMedia}
            horizontal
            pagingEnabled
            initialScrollIndex={Math.min(initialIndex, Math.max(0, freshMedia.length - 1))}
            getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(event) => setCurrentIndex(Math.round(event.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index }) => <CarouselPage media={item} active={index === currentIndex} width={width} height={stageHeight} />}
          />}
    </View>
  </Modal>;
}

export function BlogPostCard({ post, onPress, full = false }: Props) {
  const router = useAppRouter();
  const { userId } = useAuth();
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [carouselVisible, setCarouselVisible] = useState(false);
  const initials = post.author.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const visibleMedia = post.media.slice(0, 4);
  const mediaRows = Array.from({ length: Math.ceil(visibleMedia.length / 2) }, (_, rowIndex) =>
    visibleMedia.slice(rowIndex * 2, rowIndex * 2 + 2));
  const isSelfAuthor = post.author.id === userId;
  const authorIdentity = <>
    <Avatar initials={initials || "U"} imageUrl={getImagePublicUrl("profile-images", post.author.avatarPath)} size={39} />
    <View style={styles.authorCopy}>
      <Text numberOfLines={1} style={[styles.authorName, !isSelfAuthor && styles.authorNameLink]}>{post.author.displayName}</Text>
      <Text style={styles.createdAt}>{new Date(post.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</Text>
    </View>
  </>;
  const authorHeader = <>
    {isSelfAuthor
      ? <View style={styles.authorIdentity}>{authorIdentity}</View>
      : <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${post.author.displayName}'s profile`}
        hitSlop={4}
        onPress={(event) => {
          event.stopPropagation();
          router.push({ pathname: "/users/[id]", params: { id: post.author.id } });
        }}
        style={styles.authorIdentity}
      >{authorIdentity}</Pressable>}
    <BookOpen color={colors.leaf} size={17} />
  </>;
  const postBody = <BlogMentionText
    body={post.body}
    mentions={post.mentions}
    style={styles.body}
    numberOfLines={full ? undefined : 4}
    onPressMention={(mention) => mention.type === "ride"
      ? router.push({ pathname: "/rides/[id]", params: { id: mention.entityId } })
      : router.push({ pathname: "/users/[id]", params: { id: mention.entityId } })}
  />;

  return <View style={styles.card}>
    {full || !onPress ? <View style={styles.authorRow}>{authorHeader}</View>
      : <Pressable accessibilityRole="button" accessibilityLabel={`Open post by ${post.author.displayName}`} onPress={onPress} style={styles.authorRow}>{authorHeader}</Pressable>}
    {!!post.body && (full || !onPress
      ? <View style={styles.bodyPressable}>{postBody}</View>
      : <Pressable accessibilityRole="button" onPress={onPress} style={styles.bodyPressable}>{postBody}</Pressable>)}
    {mediaRows.length > 0 && <View style={styles.mediaGrid}>
      {mediaRows.map((row, rowIndex) => <View key={rowIndex} style={styles.mediaRow}>
        {row.map((media) => {
          const index = visibleMedia.findIndex((item) => item.id === media.id);
          return <MediaTile
            key={media.id}
            media={media}
            overflow={index === 3 ? post.media.length - 4 : 0}
            single={visibleMedia.length === 1}
            onPress={() => { setCarouselIndex(index); setCarouselVisible(true); }}
          />;
        })}
      </View>)}
    </View>}
    {carouselVisible && <BlogMediaCarousel
      media={post.media}
      initialIndex={carouselIndex}
      visible
      onClose={() => setCarouselVisible(false)}
    />}
  </View>;
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, padding: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  authorIdentity: { flex: 1, flexDirection: "row", alignItems: "center", gap: 9 },
  authorCopy: { flex: 1, gap: 3 },
  authorName: { color: colors.ink, fontSize: 10, fontWeight: "800" },
  authorNameLink: { color: colors.forest },
  createdAt: { color: colors.muted, fontSize: 8 },
  bodyPressable: { paddingTop: 11 },
  body: { color: colors.ink, fontSize: 10, lineHeight: 16 },
  mediaGrid: { marginTop: 11, gap: 5 },
  mediaRow: { flexDirection: "row", gap: 5 },
  tile: { position: "relative", flex: 1, aspectRatio: 1, overflow: "hidden", borderRadius: 11, backgroundColor: colors.track },
  singleTile: { flex: 0, width: "100%", aspectRatio: 1.55 },
  tileOverflow: { backgroundColor: colors.ink },
  tileImage: { width: "100%", height: "100%" },
  tilePlaceholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: 7, padding: 8, backgroundColor: colors.paleGreen },
  tileFileName: { maxWidth: "100%", color: colors.muted, fontSize: 7, textAlign: "center" },
  overflowLayer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.58)" },
  overflowText: { color: colors.surface, fontSize: 23, fontWeight: "800", textAlign: "center" },
  carousel: { flex: 1, backgroundColor: colors.paper },
  mediaLoader: { flex: 1 },
  mediaError: { alignItems: "center", justifyContent: "center" },
  carouselHeader: { minHeight: 54, paddingHorizontal: 15, paddingBottom: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  carouselTitle: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: "800" },
  carouselCount: { color: colors.muted, fontSize: 9 },
  closeButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  carouselPage: { alignItems: "center", justifyContent: "center", backgroundColor: "#111" },
  audioViewer: { width: "100%", height: "100%", padding: 24, alignItems: "center", justifyContent: "center", gap: 18, backgroundColor: colors.paper },
  audioIcon: { width: 68, height: 68, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  audioTitle: { width: "100%", color: colors.ink, fontSize: 12, fontWeight: "800", textAlign: "center" },
  audioControls: { flexDirection: "row", alignItems: "center", gap: 22 },
  audioSkip: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  audioSkipText: { color: colors.forest, fontSize: 10, fontWeight: "800" },
  audioPlay: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  audioTrack: { width: "100%", height: 5, borderRadius: 3, overflow: "hidden", backgroundColor: colors.line },
  audioProgress: { height: "100%", backgroundColor: colors.leaf },
  audioTimes: { width: "100%", flexDirection: "row", justifyContent: "space-between" },
  audioTime: { color: colors.muted, fontSize: 8 },
  viewerError: { marginHorizontal: 14, color: colors.danger, fontSize: 9, textAlign: "center" },
  textDocument: { padding: 16 },
  documentText: { color: colors.ink, fontSize: 10, lineHeight: 16, fontFamily: "monospace" },
  unsupported: { padding: 24, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#111" },
  unsupportedTitle: { color: colors.surface, fontSize: 12, fontWeight: "800", textAlign: "center" },
  unsupportedCopy: { color: colors.line, fontSize: 9, textAlign: "center" },
  openFileButton: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: colors.forest },
  openFileText: { color: colors.surface, fontSize: 9, fontWeight: "800" },
});
