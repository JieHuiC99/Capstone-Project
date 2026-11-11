import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from "react";

import { useAuth } from "./auth-provider";

/** FR-UI-04: whether this learner has seen the first-run walkthrough on this device. */
type IntroState = { seen: boolean | null; markSeen: () => Promise<void> };

const IntroContext = createContext<IntroState>({ seen: null, markSeen: async () => undefined });

export const introKey = (userId: string) => `intro_seen_v1:${userId}`;

export function IntroProvider({ children }: PropsWithChildren) {
  const userId = useAuth().session?.user.id;
  const [seen, setSeen] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    setSeen(null);
    if (!userId) return;
    AsyncStorage.getItem(introKey(userId))
      .then((value) => active && setSeen(value === "1"))
      .catch(() => active && setSeen(true)); // storage broken: never trap the learner in the intro
    return () => {
      active = false;
    };
  }, [userId]);

  const markSeen = useCallback(async () => {
    setSeen(true);
    if (userId) await AsyncStorage.setItem(introKey(userId), "1").catch(() => undefined);
  }, [userId]);

  return <IntroContext.Provider value={{ seen, markSeen }}>{children}</IntroContext.Provider>;
}

export const useIntro = () => useContext(IntroContext);
