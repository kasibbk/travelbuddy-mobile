import { useEffect, useState } from "react";
import { Bike, BookOpen, User } from "lucide-react-native";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { getImagePublicUrl, loadBlogPost } from "../lib/app-data";
import { useAppRouter } from "../lib/navigation";
import { supabase } from "../lib/supabase";
import { Avatar } from "./avatar";
import { colors } from "./theme";

type Props = { userId: string; profileId?: string | null; rideId?: string | null; blogPostId?: string | null };
type CardData = { title: string; imageUrl: string | null };

export function SharedMessageCard({ userId, profileId, rideId, blogPostId }: Props) {
  const router = useAppRouter();
  const [result, setResult] = useState<{ key: string; card: CardData | null; failed: boolean } | null>(null);
  const key = `${userId}:${profileId ?? ""}:${rideId ?? ""}:${blogPostId ?? ""}`;

  useEffect(() => {
    let active = true;
    async function load() {
      if (profileId) {
        const { data, error } = await supabase.rpc("public_profile", { p_user_id: profileId });
        if (error) throw error;
        const profile = (data as { display_name: string; avatar_path: string | null }[] | null)?.[0];
        return profile ? { title: profile.display_name, imageUrl: getImagePublicUrl("profile-images", profile.avatar_path) } : null;
      }
      if (rideId) {
        const { data: ride, error } = await supabase.from("rides").select("title, banner_image_path").eq("id", rideId).maybeSingle();
        if (error) throw error;
        return ride ? { title: ride.title, imageUrl: getImagePublicUrl("ride-banners", ride.banner_image_path) } : null;
      }
      if (blogPostId) {
        const post = await loadBlogPost(blogPostId);
        const firstImage = post.media.find((media) => media.kind === "image");
        return {
          title: post.body || `Post by ${post.author.displayName}`,
          imageUrl: firstImage?.signedUrl ?? null,
        };
      }
      return null;
    }
    void load().then((card) => {
      if (active) setResult({ key, card, failed: false });
    }).catch((cause: unknown) => {
      console.warn("[chat] Could not load shared card", cause);
      if (active) setResult({ key, card: null, failed: true });
    });
    return () => { active = false; };
  }, [userId, profileId, rideId, blogPostId, key]);

  const current = result?.key === key ? result : null;
  const card = current?.card;
  const title = card?.title ?? (current?.failed ? "Could not load shared item" : profileId ? "Profile unavailable" : blogPostId ? "Post unavailable" : "Ride unavailable");
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={card ? `Open ${card.title}` : title}
    disabled={!card}
    onPress={() => {
      if (profileId) router.push({ pathname: "/users/[id]", params: { id: profileId } });
      else if (rideId) router.push({ pathname: "/rides/[id]", params: { id: rideId } });
      else if (blogPostId) router.push({ pathname: "/blog/[id]", params: { id: blogPostId } });
    }}
    style={styles.card}
  >
    {!current ? <ActivityIndicator size="small" color={colors.forest} />
      : profileId ? <Avatar initials={card?.title.slice(0, 2).toUpperCase() ?? "?"} imageUrl={card?.imageUrl ?? null} size={42} />
        : card?.imageUrl ? <Image source={{ uri: card.imageUrl }} style={styles.image} />
          : <View style={styles.icon}>{rideId ? <Bike color={colors.forest} size={20} /> : blogPostId ? <BookOpen color={colors.forest} size={20} /> : <User color={colors.forest} size={20} />}</View>}
    <View style={styles.copy}>
      <Text style={styles.label}>{profileId ? "PROFILE" : blogPostId ? "BLOG POST" : "RIDE INVITATION"}</Text>
      <Text numberOfLines={2} style={styles.title}>{current ? title : "Loading..."}</Text>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { minWidth: 200, maxWidth: 250, padding: 9, flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 9, backgroundColor: colors.surface },
  icon: { width: 42, height: 42, borderRadius: 7, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  image: { width: 42, height: 42, borderRadius: 7 },
  copy: { flex: 1, gap: 4 },
  label: { color: colors.muted, fontSize: 8, fontWeight: "700" },
  title: { color: colors.ink, fontSize: 11, fontWeight: "700" },
});
