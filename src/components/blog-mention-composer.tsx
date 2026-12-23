import { useEffect, useMemo, useState } from "react";
import type { StyleProp, TextStyle } from "react-native";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Bike } from "lucide-react-native";
import { Avatar } from "./avatar";
import { AppText as Text, AppTextInput as TextInput } from "./app-text";
import { colors } from "./theme";
import {
  BlogMentionCandidateData,
  BlogMentionInput,
  BlogRideMentionCandidateData,
  getImagePublicUrl,
  loadBlogMentionCandidates,
  loadBlogRideMentionCandidates,
} from "../lib/app-data";

type ActiveMention = {
  type: "user" | "ride";
  startIndex: number;
  endIndex: number;
  query: string;
};

type Suggestion =
  | { type: "user"; id: string; label: string; avatarPath: string | null; detail: string }
  | { type: "ride"; id: string; label: string; avatarPath: null; detail: string };

type Lookup = {
  key: string;
  suggestions: Suggestion[];
  loading: boolean;
  error: string;
};

type Props = {
  value: string;
  onChangeText: (value: string) => void;
  mentions: BlogMentionInput[];
  onMentionsChange: (mentions: BlogMentionInput[]) => void;
  placeholder: string;
  editable?: boolean;
  maxLength?: number;
  inputStyle?: StyleProp<TextStyle>;
};

function findActiveMention(value: string, cursor: number): ActiveMention | null {
  if (cursor <= 0) return null;
  const userIndex = value.lastIndexOf("@", cursor - 1);
  const rideIndex = value.lastIndexOf("#", cursor - 1);
  const startIndex = Math.max(userIndex, rideIndex);
  if (startIndex < 0) return null;
  const type = value[startIndex] === "@" ? "user" : "ride";
  const previous = value[startIndex - 1] ?? "";
  if (startIndex > 0 && !/\s/.test(previous) && !"([{,".includes(previous)) return null;
  let endIndex = startIndex + 1;
  while (endIndex < value.length && !/[\s,!?;:()[\]{}]/.test(value[endIndex])) endIndex += 1;
  if (cursor > endIndex) return null;
  return { type, startIndex, endIndex, query: value.slice(startIndex + 1, endIndex) };
}

function adjustMentionsForEdit(
  mentions: BlogMentionInput[],
  previous: string,
  next: string,
): BlogMentionInput[] {
  let prefix = 0;
  while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < previous.length - prefix && suffix < next.length - prefix
    && previous[previous.length - suffix - 1] === next[next.length - suffix - 1]) suffix += 1;
  const previousChangeEnd = previous.length - suffix;
  const delta = next.length - previous.length;
  return mentions.flatMap((mention) => {
    if (mention.endIndex <= prefix) return [mention];
    if (mention.startIndex >= previousChangeEnd) {
      return [{ ...mention, startIndex: mention.startIndex + delta, endIndex: mention.endIndex + delta }];
    }
    return [];
  });
}

function mapUserSuggestions(rows: BlogMentionCandidateData[]): Suggestion[] {
  return rows.map((row) => ({
    type: "user",
    id: row.id,
    label: row.displayName,
    avatarPath: row.avatarPath,
    detail: "Friend",
  }));
}

function mapRideSuggestions(rows: BlogRideMentionCandidateData[]): Suggestion[] {
  return rows.map((row) => ({
    type: "ride",
    id: row.id,
    label: row.title,
    avatarPath: null,
    detail: `${row.route} · ${new Date(row.startsAt).toLocaleDateString()}`,
  }));
}

export function BlogMentionComposer({
  value,
  onChangeText,
  mentions,
  onMentionsChange,
  placeholder,
  editable = true,
  maxLength = 5000,
  inputStyle,
}: Props) {
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const activeMention = useMemo(
    () => findActiveMention(value, selection.start),
    [selection.start, value],
  );
  const lookupKey = activeMention ? `${activeMention.type}:${activeMention.query}` : "";

  useEffect(() => {
    if (!activeMention) return;
    let active = true;
    const timer = setTimeout(() => {
      setLookup({ key: lookupKey, suggestions: [], loading: true, error: "" });
      const request = activeMention.type === "user"
        ? loadBlogMentionCandidates(activeMention.query).then(mapUserSuggestions)
        : loadBlogRideMentionCandidates(activeMention.query).then(mapRideSuggestions);
      request
        .then((suggestions) => {
          if (active) setLookup({ key: lookupKey, suggestions, loading: false, error: "" });
        })
        .catch((cause: unknown) => {
          if (active) setLookup({
            key: lookupKey,
            suggestions: [],
            loading: false,
            error: cause instanceof Error ? cause.message : "Could not load suggestions.",
          });
        });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [activeMention, lookupKey]);

  function changeText(next: string) {
    onMentionsChange(adjustMentionsForEdit(mentions, value, next));
    onChangeText(next);
  }

  function selectSuggestion(suggestion: Suggestion) {
    if (!activeMention) return;
    const before = value.slice(0, activeMention.startIndex);
    const after = value.slice(activeMention.endIndex);
    const prefix = activeMention.type === "user" ? "@" : "#";
    const token = `${prefix}${suggestion.label.replace(/\s+/g, "")}`;
    const separator = after && !/^[\s.,!?;:)]/.test(after) ? " " : "";
    const insertion = `${token}${separator}`;
    const delta = insertion.length - (activeMention.endIndex - activeMention.startIndex);
    onMentionsChange([
      ...mentions.flatMap((mention) => {
        if (mention.endIndex <= activeMention.startIndex) return [mention];
        if (mention.startIndex >= activeMention.endIndex) {
          return [{ ...mention, startIndex: mention.startIndex + delta, endIndex: mention.endIndex + delta }];
        }
        return [];
      }),
      {
        type: suggestion.type,
        entityId: suggestion.id,
        startIndex: before.length,
        endIndex: before.length + token.length,
      },
    ]);
    onChangeText(`${before}${insertion}${after}`);
    const cursor = before.length + insertion.length;
    setSelection({ start: cursor, end: cursor });
    setLookup(null);
  }

  const visibleLookup = activeMention && lookup?.key === lookupKey ? lookup : null;

  return <View style={styles.container}>
    <TextInput
      value={value}
      selection={selection}
      onSelectionChange={(event) => setSelection(event.nativeEvent.selection)}
      onChangeText={changeText}
      placeholder={placeholder}
      placeholderTextColor={colors.subtle}
      multiline
      maxLength={maxLength}
      editable={editable}
      style={[styles.input, inputStyle]}
    />
    {visibleLookup && <View style={styles.suggestions}>
      {visibleLookup.loading ? <ActivityIndicator size="small" color={colors.leaf} style={styles.loader} />
        : visibleLookup.error ? <Text accessibilityRole="alert" style={styles.error}>{visibleLookup.error}</Text>
          : visibleLookup.suggestions.length === 0
            ? <Text style={styles.empty}>{activeMention?.type === "user" ? "No eligible friends" : "No rides you can mention"}</Text>
            : visibleLookup.suggestions.map((suggestion) => <Pressable
              key={`${suggestion.type}-${suggestion.id}`}
              accessibilityRole="button"
              accessibilityLabel={suggestion.type === "user" ? `Mention ${suggestion.label}` : `Mention ride ${suggestion.label}`}
              onPress={() => selectSuggestion(suggestion)}
              style={styles.suggestion}
            >
              {suggestion.type === "user"
                ? <Avatar initials={suggestion.label.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "U"} imageUrl={getImagePublicUrl("profile-images", suggestion.avatarPath)} size={27} />
                : <View style={styles.rideIcon}><Bike color={colors.forest} size={15} /></View>}
              <View style={styles.suggestionCopy}>
                <Text numberOfLines={1} style={styles.suggestionTitle}>{suggestion.label}</Text>
                <Text numberOfLines={1} style={styles.suggestionDetail}>{suggestion.detail}</Text>
              </View>
            </Pressable>)}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  input: { flex: 1, color: colors.ink, fontSize: 10, textAlignVertical: "top" },
  suggestions: { marginTop: 6, padding: 5, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.surface },
  loader: { paddingVertical: 9 },
  empty: { paddingHorizontal: 8, paddingVertical: 9, color: colors.muted, fontSize: 8 },
  error: { paddingHorizontal: 8, paddingVertical: 9, color: colors.danger, fontSize: 8 },
  suggestion: { minHeight: 39, paddingHorizontal: 6, flexDirection: "row", alignItems: "center", gap: 8 },
  rideIcon: { width: 27, height: 27, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  suggestionCopy: { flex: 1, gap: 2 },
  suggestionTitle: { color: colors.ink, fontSize: 9, fontWeight: "700" },
  suggestionDetail: { color: colors.muted, fontSize: 7 },
});
