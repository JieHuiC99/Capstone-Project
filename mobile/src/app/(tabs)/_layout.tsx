import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router/js-tabs";
import type { ComponentProps } from "react";

import { colors } from "@/components/ui";

type IconName = ComponentProps<typeof Ionicons>["name"];

const TABS: { name: string; title: string; header: string; icon: IconName }[] = [
  { name: "index", title: "Home", header: "Language Coach", icon: "home-outline" },
  { name: "review", title: "Review", header: "Review", icon: "albums-outline" },
  { name: "learn", title: "Learn", header: "Learn", icon: "chatbubbles-outline" },
  { name: "progress", title: "Progress", header: "Progress", icon: "stats-chart-outline" },
  { name: "profile", title: "Profile", header: "Profile", icon: "person-circle-outline" },
];

/** The five main areas of the app, one tap away (replaces Home's list of buttons). */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerTitleAlign: "center",
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 12 },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            headerTitle: tab.header,
            tabBarAccessibilityLabel: tab.title,
            // SDK 58 types allow a null colour; fall back to the theme's muted colour.
            tabBarIcon: ({ color, size }) => (
              <Ionicons name={tab.icon} color={typeof color === "string" ? color : colors.muted} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
