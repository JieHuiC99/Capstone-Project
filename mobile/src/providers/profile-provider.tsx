import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from "react";

import { getMyProfile, updateMyProfile, type Profile, type ProfileChanges } from "@/lib/profile";
import { setLearningLanguage } from "@/lib/speech";
import { useAuth } from "./auth-provider";

type ProfileState = {
  profile: Profile | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  update: (changes: ProfileChanges) => Promise<Profile>;
  /** Replace the cached profile with one the API returned (e.g. after consent). */
  replace: (profile: Profile) => void;
};

const ProfileContext = createContext<ProfileState | null>(null);

/** Loads the signed-in learner's profile from Django (/api/me/) and exposes updates. */
export function ProfileProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    if (!userId) {
      setProfile(null);
      return;
    }
    setIsLoading(true);
    try {
      setProfile(await getMyProfile());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your profile.");
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Spoken text follows the language being learnt (ADR-011).
  useEffect(() => {
    setLearningLanguage(profile?.target_language ?? "ja");
  }, [profile?.target_language]);

  const update = useCallback(async (changes: ProfileChanges) => {
    const updated = await updateMyProfile(changes);
    setProfile(updated);
    return updated;
  }, []);

  return (
    <ProfileContext.Provider
      value={{ profile, isLoading, error, refresh, update, replace: setProfile }}
    >
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile(): ProfileState {
  const context = useContext(ProfileContext);
  if (!context) throw new Error("useProfile must be used inside <ProfileProvider>.");
  return context;
}

/** The profile state when inside the provider, else null (for components that also render alone). */
export function useOptionalProfile(): ProfileState | null {
  return useContext(ProfileContext);
}
