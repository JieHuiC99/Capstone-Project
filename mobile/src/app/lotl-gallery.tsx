import { StyleSheet, Text, View } from "react-native";

import { LOTL_EMOTIONS, LOTL_LABELS, Lotl, type LotlSize } from "@/components/lotl";
import { Body, Card, Eyebrow, Screen } from "@/components/ui";
import { fonts, palette, type } from "@/theme";

const SIZES: LotlSize[] = ["sm", "md", "lg"];

/** Every Lotl emotion at every size, for checking the art and taking report screenshots (FR-UI-03). */
export default function LotlGallery() {
  return (
    <Screen>
      <Eyebrow>Meet Lotl</Eyebrow>
      <Text style={type.h1}>Lotl&apos;s moods</Text>
      <Body>
        Lotl shows what the app is doing: listening while you speak, thinking while the AI answers,
        proud when you get it right. Axolotls regrow what they lose, the way your reviews bring words back.
      </Body>
      {LOTL_EMOTIONS.map((emotion) => (
        <Card key={emotion} style={styles.card}>
          <Text style={styles.name}>{emotion}</Text>
          <Text style={type.micro}>{LOTL_LABELS[emotion]}</Text>
          <View style={styles.row}>
            {SIZES.map((size) => (
              <View key={size} style={styles.cell}>
                <Lotl emotion={emotion} size={size} />
                <Text style={type.micro}>{size}</Text>
              </View>
            ))}
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6 },
  name: { fontFamily: fonts.bold, fontSize: 17, color: palette.roseDeep, textTransform: "capitalize" },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-around", gap: 12 },
  cell: { alignItems: "center", gap: 4 },
});
