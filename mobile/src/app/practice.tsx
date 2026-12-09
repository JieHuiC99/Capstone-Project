import { Redirect, type Href } from "expo-router";

/**
 * Speaking practice is now the Voice mode of Talk with Lotl (9 Dec feedback: one feature).
 * Old links and bookmarks still land in the right place.
 */
export default function PracticeRedirect() {
  return <Redirect href={"/chat?mode=voice" as Href} />;
}
