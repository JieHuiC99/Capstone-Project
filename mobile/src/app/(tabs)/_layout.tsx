import { Tabs } from "expo-router/js-tabs";

import { AnimatedTabBar, TopNav, type TabSpec } from "@/components/tab-bar";
import { InTabsContext } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { fonts, palette } from "@/theme";

const TABS: (TabSpec & { header: string })[] = [
  { name: "index", title: "Home", header: "Lotl", icon: "home-outline", iconActive: "home" },
  { name: "review", title: "Review", header: "Review", icon: "albums-outline", iconActive: "albums" },
  { name: "learn", title: "Learn", header: "Learn", icon: "chatbubbles-outline", iconActive: "chatbubbles" },
  { name: "progress", title: "Progress", header: "Progress", icon: "stats-chart-outline", iconActive: "stats-chart" },
  { name: "profile", title: "Profile", header: "Profile", icon: "person-circle-outline", iconActive: "person-circle" },
];

/**
 * The five main areas of the app, with a floating animated tab bar (ADR-009). On a laptop-wide
 * window the tabs become a magenta top navigation bar (ADR-028, 7 Dec) and the page titles move
 * into the pages.
 */
export default function TabsLayout() {
  const { wide } = useLayout();
  return (
    <InTabsContext.Provider value>
      <Tabs
        screenOptions={{
          tabBarPosition: wide ? "top" : "bottom",
          animation: "none", // no sliding or fading between tabs (14 Dec: it felt too flowy)
          headerShown: false, // phones: each tab draws its own PageHeader; laptops: the top bar
          headerTitleAlign: "center",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: palette.wash },
          headerTitleStyle: { fontFamily: fonts.bold, color: palette.ink },
          sceneStyle: { backgroundColor: palette.wash },
        }}
        tabBar={({ state, navigateToTab }) => {
          // SDK 58 tab bar API: match routes by name, navigate by route key.
          const activeName = state.routes[state.index]?.name;
          const Bar = wide ? TopNav : AnimatedTabBar;
          return (
            <Bar
              tabs={TABS}
              activeIndex={Math.max(0, TABS.findIndex((t) => t.name === activeName))}
              onSelect={(name) => {
                const route = state.routes.find((r) => r.name === name);
                if (route && name !== activeName) navigateToTab(route.key);
              }}
            />
          );
        }}
      >
        {TABS.map((tab) => (
          <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title, headerTitle: tab.header }} />
        ))}
      </Tabs>
    </InTabsContext.Provider>
  );
}
