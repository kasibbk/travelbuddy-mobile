import { useCallback, useMemo, useState, type ReactElement } from "react";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { ArrowLeft, FilePlus2, FileText, Film, ImagePlus, MessageCircle, Music2, Send, Share2, X } from "lucide-react-native";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText as Text } from "../../components/app-text";
import { Avatar } from "../../components/avatar";
import { BlogMentionComposer } from "../../components/blog-mention-composer";
import { BlogMentionText } from "../../components/blog-mention-text";
import { BlogMediaCarousel, BlogPostCard } from "../../components/blog-post-card";
import { EmptyState } from "../../components/empty-state";
import { PageShell } from "../../components/page-shell";
import { colors } from "../../components/theme";
import { useAuth } from "../../components/auth-provider";
import { useAppRouter } from "../../lib/navigation";
import {
  BlogCommentData,
  BlogMentionData,
  BlogMentionInput,
  BlogPostData,
  BlogPostMediaData,
  createBlogComment,
  getAttachmentKind,
  getImagePublicUrl,
  ImageUploadAsset,
  loadBlogComments,
  loadBlogPost,
  MAX_MESSAGE_ATTACHMENT_SIZE_BYTES,
} from "../../lib/app-data";

type DraftMedia = ImageUploadAsset & { id: string };

type Props = {
  comment: BlogCommentData;
  childrenByParent: Map<string, BlogCommentData[]>;
  depth: number;
  currentUserId: string | null;
  onReply: (comment: BlogCommentData) => void;
  onPressMention: (mention: BlogMentionData) => void;
  onPressUser: (userId: string) => void;
};

function CommentMediaGrid({ media }: { media: BlogPostMediaData[] }) {
  const [carouselVisible, setCarouselVisible] = useState(false);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const visibleMedia = media.slice(0, 4);
  return <>
    {media.length > 0 && <View style={styles.commentMediaGrid}>
      {visibleMedia.map((item, index) => <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityLabel={index === 3 && media.length > 4 ? `View all media, ${media.length - 4} more` : `View ${item.fileName}`}
        onPress={() => { setCarouselIndex(index); setCarouselVisible(true); }}
        style={styles.commentMediaTile}
      >
        {item.kind === "image" ? <Image source={{ uri: item.signedUrl }} resizeMode="cover" style={styles.commentMediaImage} />
          : <View style={styles.commentMediaPlaceholder}>
            {item.kind === "video" ? <Film color={colors.forest} size={15} />
              : item.kind === "audio" ? <Music2 color={colors.forest} size={15} />
                : <FileText color={colors.forest} size={15} />}
          </View>}
        {index === 3 && media.length > 4 && <View pointerEvents="none" style={styles.commentMediaOverflow}>
          <Text style={styles.commentMediaOverflowText}>+{media.length - 4}</Text>
        </View>}
      </Pressable>)}
    </View>}
    {carouselVisible && <BlogMediaCarousel
      media={media}
      initialIndex={carouselIndex}
      visible
      onClose={() => setCarouselVisible(false)}
    />}
  </>;
}

function CommentThread({ comment, childrenByParent, depth, currentUserId, onReply, onPressMention, onPressUser }: Props): ReactElement {
  const initials = comment.author.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const isSelf = comment.author.id === currentUserId;
  return <View style={[styles.comment, depth > 0 && { marginLeft: Math.min(depth, 4) * 12 }]}>
    {isSelf
      ? <Avatar initials={initials || "U"} imageUrl={getImagePublicUrl("profile-images", comment.author.avatarPath)} size={31} />
      : <Pressable accessibilityRole="button" accessibilityLabel={`View ${comment.author.displayName}'s profile`} onPress={() => onPressUser(comment.author.id)}>
          <Avatar initials={initials || "U"} imageUrl={getImagePublicUrl("profile-images", comment.author.avatarPath)} size={31} />
        </Pressable>}
    <View style={styles.commentContent}>
      <View style={styles.commentBubble}>
        {isSelf
          ? <Text style={styles.commentAuthor}>{comment.author.displayName}</Text>
          : <Pressable accessibilityRole="button" accessibilityLabel={`View ${comment.author.displayName}'s profile`} hitSlop={4} onPress={() => onPressUser(comment.author.id)}>
              <Text style={[styles.commentAuthor, styles.commentAuthorLink]}>{comment.author.displayName}</Text>
            </Pressable>}
        {!!comment.body && <BlogMentionText
          body={comment.body}
          mentions={comment.mentions}
          style={styles.commentBody}
          onPressMention={onPressMention}
        />}
        <CommentMediaGrid media={comment.media} />
      </View>
      <Pressable accessibilityRole="button" onPress={() => onReply(comment)} style={styles.replyButton}>
        <Text style={styles.replyText}>Reply</Text>
      </Pressable>
      {(childrenByParent.get(comment.id) ?? []).map((reply) => <CommentThread
        key={reply.id}
        comment={reply}
        childrenByParent={childrenByParent}
        depth={depth + 1}
        currentUserId={currentUserId}
        onReply={onReply}
        onPressMention={onPressMention}
        onPressUser={onPressUser}
      />)}
    </View>
  </View>;
}

export default function BlogPostScreen() {
  const router = useAppRouter();
  const insets = useSafeAreaInsets();
  const { id: idParam } = useLocalSearchParams<{ id?: string }>();
  const postId = typeof idParam === "string" ? idParam : null;
  const { ready, userId } = useAuth();
  const [post, setPost] = useState<BlogPostData | null>(null);
  const [comments, setComments] = useState<BlogCommentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const [commentError, setCommentError] = useState("");
  const [draft, setDraft] = useState("");
  const [replyTarget, setReplyTarget] = useState<BlogCommentData | null>(null);
  const [media, setMedia] = useState<DraftMedia[]>([]);
  const [mentions, setMentions] = useState<BlogMentionInput[]>([]);
  const [picking, setPicking] = useState(false);

  useFocusEffect(useCallback(() => {
    if (!ready) return;
    if (!userId || !postId) {
      setLoading(false);
      setError(userId ? "This post is unavailable." : "Sign in to view this post.");
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([loadBlogPost(postId), loadBlogComments(postId)])
      .then(([loadedPost, loadedComments]) => {
        if (!active) return;
        setPost(loadedPost);
        setComments(loadedComments);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load this post.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ready, userId, postId]));

  const childrenByParent = useMemo(() => {
    const groups = new Map<string, BlogCommentData[]>();
    comments.forEach((comment) => {
      if (!comment.parentCommentId) return;
      const children = groups.get(comment.parentCommentId) ?? [];
      children.push(comment);
      groups.set(comment.parentCommentId, children);
    });
    return groups;
  }, [comments]);
  const topLevelComments = comments.filter((comment) => !comment.parentCommentId);

  function openMention(mention: BlogMentionData) {
    if (mention.type === "ride") {
      router.push({ pathname: "/rides/[id]", params: { id: mention.entityId } });
    } else {
      router.push({ pathname: "/users/[id]", params: { id: mention.entityId } });
    }
  }

  function addMedia(assets: ImageUploadAsset[]) {
    const oversized = assets.find((asset) => asset.fileSize != null && asset.fileSize > MAX_MESSAGE_ATTACHMENT_SIZE_BYTES);
    if (oversized) {
      setCommentError(`${oversized.fileName ?? "A selected file"} is larger than 20 MB.`);
      return;
    }
    setMedia((current) => [...current, ...assets.map((asset) => ({
      ...asset,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    }))]);
    setCommentError("");
  }

  async function pickPhotosAndVideos() {
    if (picking || posting) return;
    setPicking(true);
    setCommentError("");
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
      setCommentError(cause instanceof Error ? cause.message : "Could not select photos or videos.");
    } finally {
      setPicking(false);
    }
  }

  async function pickDocuments() {
    if (picking || posting) return;
    setPicking(true);
    setCommentError("");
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
      setCommentError(cause instanceof Error ? cause.message : "Could not select files.");
    } finally {
      setPicking(false);
    }
  }

  async function submitComment() {
    if (!userId || !postId || (!draft.trim() && media.length === 0) || posting || picking) return;
    setPosting(true);
    setCommentError("");
    try {
      await createBlogComment(postId, draft, replyTarget?.id ?? null, userId, media, mentions);
      setDraft("");
      setMedia([]);
      setMentions([]);
      setReplyTarget(null);
      try {
        setComments(await loadBlogComments(postId));
      } catch (cause) {
        setCommentError(`Comment posted, but the thread could not refresh: ${cause instanceof Error ? cause.message : "please try again."}`);
      }
    } catch (cause) {
      setCommentError(cause instanceof Error ? cause.message : "Could not post your comment.");
    } finally {
      setPosting(false);
    }
  }

  return <PageShell showFloatingActions>
    <View style={[styles.header, { paddingTop: Math.max(8, insets.top + 6) }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to blog" onPress={() => router.back()} style={styles.backButton}>
        <ArrowLeft color={colors.ink} size={19} />
      </Pressable>
      <Text style={styles.headerTitle}>Post</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Share post to a chat"
        disabled={!post}
        onPress={() => post && router.push({ pathname: "/share", params: { blogPostId: post.id } })}
        style={styles.shareButton}
      >
        <Share2 color={colors.forest} size={17} />
      </Pressable>
    </View>
    {loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
      : error ? <EmptyState icon={MessageCircle} title="Post unavailable" description={error} />
        : post ? <>
          <BlogPostCard post={post} full />
          <View style={styles.commentsSection}>
            <View style={styles.commentsHeading}>
              <View>
                <Text style={styles.eyebrow}>CONVERSATION</Text>
                <Text style={styles.sectionTitle}>Comments</Text>
              </View>
              <Text style={styles.commentCount}>{comments.length}</Text>
            </View>
            {topLevelComments.length
              ? topLevelComments.map((comment) => <CommentThread
                key={comment.id}
                comment={comment}
                childrenByParent={childrenByParent}
                depth={0}
                currentUserId={userId}
                onReply={(target) => { setReplyTarget(target); setCommentError(""); }}
                onPressMention={openMention}
                onPressUser={(targetId) => router.push({ pathname: "/users/[id]", params: { id: targetId } })}
              />)
              : <Text style={styles.emptyComments}>Start the conversation with a comment.</Text>}
            {!!replyTarget && <View style={styles.replyingTo}>
              <Text numberOfLines={1} style={styles.replyingText}>Replying to {replyTarget.author.displayName}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={() => setReplyTarget(null)}><X color={colors.muted} size={16} /></Pressable>
            </View>}
            <View style={styles.composer}>
              <BlogMentionComposer
                value={draft}
                onChangeText={(value) => { setDraft(value); setCommentError(""); }}
                mentions={mentions}
                onMentionsChange={setMentions}
                placeholder={replyTarget ? "Write a reply..." : "Write a comment..."}
                maxLength={5000}
                editable={!posting}
                inputStyle={styles.commentInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Post comment"
                disabled={(!draft.trim() && media.length === 0) || posting || picking || !userId}
                onPress={() => void submitComment()}
                style={[styles.sendButton, ((!draft.trim() && media.length === 0) || posting || picking || !userId) && styles.sendDisabled]}
              >
                {posting ? <ActivityIndicator size="small" color={colors.surface} /> : <Send color={colors.surface} size={16} />}
              </Pressable>
            </View>
            <View style={styles.pickerActions}>
              <Pressable accessibilityRole="button" disabled={picking || posting} onPress={() => void pickPhotosAndVideos()} style={styles.pickerButton}>
                {picking ? <ActivityIndicator size="small" color={colors.forest} /> : <ImagePlus color={colors.forest} size={15} />}
                <Text style={styles.pickerText}>Photos & videos</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={picking || posting} onPress={() => void pickDocuments()} style={styles.pickerButton}>
                <FilePlus2 color={colors.forest} size={15} />
                <Text style={styles.pickerText}>Audio & files</Text>
              </Pressable>
            </View>
            {media.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.draftMediaList}>
              {media.map((asset) => {
                const kind = getAttachmentKind(asset.mimeType, asset.fileName);
                return <View key={asset.id} style={styles.draftMediaItem}>
                  {kind === "image" ? <Image source={{ uri: asset.uri }} resizeMode="cover" style={styles.draftMediaImage} />
                    : <View style={styles.draftMediaPlaceholder}>
                      {kind === "video" ? <Film color={colors.forest} size={16} />
                        : kind === "audio" ? <Music2 color={colors.forest} size={16} />
                          : <FileText color={colors.forest} size={16} />}
                    </View>}
                  <Text numberOfLines={1} style={styles.draftMediaName}>{asset.fileName ?? "Media"}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${asset.fileName ?? "media"}`}
                    disabled={posting}
                    onPress={() => setMedia((current) => current.filter((item) => item.id !== asset.id))}
                    style={styles.removeMedia}
                  ><X color={colors.surface} size={12} /></Pressable>
                </View>;
              })}
            </ScrollView>}
            {!!commentError && <Text accessibilityRole="alert" style={styles.error}>{commentError}</Text>}
          </View>
        </> : null}
  </PageShell>;
}

const styles = StyleSheet.create({
  header: { minHeight: 55, paddingHorizontal: 15, paddingBottom: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  backButton: { width: 36, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 19, backgroundColor: colors.surface },
  headerTitle: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: "800" },
  shareButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, backgroundColor: colors.paleGreen },
  loader: { marginTop: 28 },
  commentsSection: { marginTop: 24, paddingHorizontal: 16, paddingBottom: 18 },
  commentsHeading: { marginBottom: 14, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  eyebrow: { color: colors.muted, fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  sectionTitle: { marginTop: 4, color: colors.ink, fontFamily: "Georgia", fontSize: 22, fontWeight: "500" },
  commentCount: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  emptyComments: { marginBottom: 13, color: colors.muted, fontSize: 9 },
  comment: { marginBottom: 12, flexDirection: "row", alignItems: "flex-start", gap: 8 },
  commentContent: { flex: 1, gap: 4 },
  commentBubble: { padding: 10, borderRadius: 12, backgroundColor: colors.surface },
  commentAuthor: { marginBottom: 4, color: colors.ink, fontSize: 9, fontWeight: "800" },
  commentAuthorLink: { color: colors.forest },
  commentBody: { color: colors.ink, fontSize: 10, lineHeight: 16 },
  commentMediaGrid: { marginTop: 8, flexDirection: "row", flexWrap: "wrap", gap: 4 },
  commentMediaTile: { position: "relative", width: 48, height: 48, overflow: "hidden", borderRadius: 8, backgroundColor: colors.track },
  commentMediaImage: { width: "100%", height: "100%" },
  commentMediaPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  commentMediaOverflow: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.58)" },
  commentMediaOverflowText: { color: colors.surface, fontSize: 16, fontWeight: "800" },
  replyButton: { alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 3 },
  replyText: { color: colors.leaf, fontSize: 8, fontWeight: "700" },
  replyingTo: { marginBottom: 6, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  replyingText: { flex: 1, color: colors.muted, fontSize: 8 },
  composer: { minHeight: 48, padding: 6, borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.surface, flexDirection: "row", alignItems: "flex-end", gap: 6 },
  commentInput: { flex: 1, minHeight: 52, maxHeight: 150, paddingHorizontal: 8, paddingVertical: 7, color: colors.ink, fontSize: 10, lineHeight: 15, textAlignVertical: "top" },
  sendButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  sendDisabled: { opacity: 0.45 },
  pickerActions: { marginTop: 7, flexDirection: "row", gap: 7 },
  pickerButton: { minHeight: 34, flex: 1, paddingHorizontal: 7, borderWidth: 1, borderColor: colors.line, borderRadius: 10, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  pickerText: { color: colors.forest, fontSize: 8, fontWeight: "700" },
  draftMediaList: { gap: 8, paddingTop: 8, paddingBottom: 3 },
  draftMediaItem: { position: "relative", width: 57, alignItems: "center" },
  draftMediaImage: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.track },
  draftMediaPlaceholder: { width: 48, height: 48, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  draftMediaName: { width: 55, marginTop: 3, color: colors.muted, fontSize: 7, textAlign: "center" },
  removeMedia: { position: "absolute", top: 1, right: 2, width: 19, height: 19, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(25, 45, 40, 0.78)" },
  error: { marginTop: 7, color: colors.danger, fontSize: 8 },
});
