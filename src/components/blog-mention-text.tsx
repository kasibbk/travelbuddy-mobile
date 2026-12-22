import type { ReactElement } from "react";
import type { StyleProp, TextStyle } from "react-native";
import { AppText as Text } from "./app-text";
import { colors } from "./theme";
import { BlogMentionData } from "../lib/app-data";

type Props = {
  body: string;
  mentions: BlogMentionData[];
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  onPressMention?: (mention: BlogMentionData) => void;
};

export function BlogMentionText({ body, mentions, style, numberOfLines, onPressMention }: Props): ReactElement {
  const characters = Array.from(body);
  const orderedMentions = [...mentions].sort((left, right) => left.startIndex - right.startIndex);
  const parts: ReactElement[] = [];
  let cursor = 0;
  orderedMentions.forEach((mention) => {
    if (mention.startIndex < cursor || mention.endIndex > characters.length) return;
    if (mention.startIndex > cursor) {
      parts.push(<Text key={`text-${cursor}`}>{characters.slice(cursor, mention.startIndex).join("")}</Text>);
    }
    parts.push(<Text
      key={`${mention.type}-${mention.startIndex}`}
      accessibilityRole={onPressMention ? "link" : undefined}
      onPress={onPressMention ? () => onPressMention(mention) : undefined}
      style={[styles.mention, mention.type === "ride" && styles.rideMention]}
    >
      {characters.slice(mention.startIndex, mention.endIndex).join("")}
    </Text>);
    cursor = mention.endIndex;
  });
  if (cursor < characters.length) parts.push(<Text key={`text-${cursor}`}>{characters.slice(cursor).join("")}</Text>);
  return <Text numberOfLines={numberOfLines} style={style}>{parts}</Text>;
}

const styles = {
  mention: { color: colors.forest, fontWeight: "800" as const },
  rideMention: { color: colors.gold },
};
