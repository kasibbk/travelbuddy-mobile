import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { BookOpen, Plus } from "lucide-react-native";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { AppHeader } from "../../../components/app-header";
import { AppText as Text } from "../../../components/app-text";
import { BlogPostCard } from "../../../components/blog-post-card";
import { EmptyState } from "../../../components/empty-state";
import { PageShell } from "../../../components/page-shell";
import { colors } from "../../../components/theme";
import { useAuth } from "../../../components/auth-provider";
import { BlogPostData, loadBlogPosts } from "../../../lib/app-data";
import { useAppRouter } from "../../../lib/navigation";

export default function BlogFeedScreen() {
  const router = useAppRouter();
  const { ready, userId } = useAuth();
  const [posts, setPosts] = useState<BlogPostData[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async (isPull = false) => {
    if (!ready) return;
    if (!userId) {
      setPosts([]);
      setError("Sign in to view community posts.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (isPull) setRefreshing(true);
    setError("");
    try {
      setPosts(await loadBlogPosts(50));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load blog posts.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [ready, userId]);

  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));

  return <PageShell
    showFloatingActions
    showAppTopBar
    refreshing={refreshing}
    onRefresh={() => void refresh(true)}
  >
    <AppHeader title="Blog" />
    <View style={styles.heading}>
      <View>
        <Text style={styles.eyebrow}>FROM THE COMMUNITY</Text>
        <Text style={styles.title}>Road stories</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={() => router.push("/blog/new")} style={styles.newPost}>
        <Plus color={colors.surface} size={15} />
        <Text style={styles.newPostText}>New post</Text>
      </Pressable>
    </View>
    {loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} />
      : error ? <EmptyState icon={BookOpen} title="Posts couldn’t load" description={error} />
        : posts.length ? <View style={styles.feed}>
          {posts.map((post) => <BlogPostCard
            key={post.id}
            post={post}
            onPress={() => router.push({ pathname: "/blog/[id]", params: { id: post.id } })}
          />)}
        </View> : <EmptyState icon={BookOpen} title="No posts yet" description="Share a ride story, photo, video or useful travel tip." />}
  </PageShell>;
}

const styles = StyleSheet.create({
  heading: { marginHorizontal: 18, marginBottom: 13, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  eyebrow: { color: colors.muted, fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  title: { marginTop: 4, color: colors.ink, fontFamily: "Georgia", fontSize: 22, fontWeight: "500" },
  newPost: { minHeight: 34, paddingHorizontal: 11, borderRadius: 16, backgroundColor: colors.forest, flexDirection: "row", alignItems: "center", gap: 5 },
  newPostText: { color: colors.surface, fontSize: 8, fontWeight: "800" },
  feed: { gap: 13, paddingBottom: 8 },
  loader: { marginTop: 28 },
});
