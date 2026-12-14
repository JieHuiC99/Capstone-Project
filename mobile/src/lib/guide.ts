import AsyncStorage from "@react-native-async-storage/async-storage";

/** Where "I opened the getting-started guide" is remembered on this device. */
export const GUIDE_SEEN_KEY = "lotl.guide-seen";

export const hasSeenGuide = () =>
  AsyncStorage.getItem(GUIDE_SEEN_KEY)
    .then((v) => v === "1")
    .catch(() => true); // if storage fails, do not nag
export const markGuideSeen = () => AsyncStorage.setItem(GUIDE_SEEN_KEY, "1").catch(() => undefined);

export type GuideStep = {
  icon: string;
  title: string;
  /** What it is. */
  what: string;
  /** What the learner gets out of it. */
  why: string;
  href: string;
  action: string;
};

/** The first-day path through the app, in the order a new learner should try it (15 Dec). */
export function guideSteps(language: string): GuideStep[] {
  return [
    {
      icon: "albums-outline",
      title: "Learn your first words",
      what: "Short flashcard sessions. Lotl shows each word just before you would forget it.",
      why: "Words stick for good with only a few minutes a day.",
      href: "/review",
      action: "Open Review",
    },
    {
      icon: "chatbubbles-outline",
      title: `Talk with Lotl in ${language}`,
      what: `Chat by typing or speaking. Lotl corrects your grammar gently and keeps to your level. Stuck for words? Type it in English and Lotl says it in ${language} for you.`,
      why: "You practise real sentences, which is what exams and real life ask for.",
      href: "/chat",
      action: "Start a chat",
    },
    {
      icon: "cafe-outline",
      title: "Walk down the 3D street",
      what: "Explore a little street: read the shop signs, tap things to learn their words, talk to people, then step into the café to order a drink.",
      why: "You learn words in a real situation and practise speaking with no pressure.",
      href: "/street",
      action: "Walk the street",
    },
    {
      icon: "mic-outline",
      title: "Say it out loud",
      what: "Lotl asks a question and you answer by voice, then you see how close you were.",
      why: "Better pronunciation, and the confidence to speak.",
      href: "/chat?mode=voice",
      action: "Practise speaking",
    },
    {
      icon: "stats-chart-outline",
      title: "Watch yourself improve",
      what: "Your daily goal, streak, words learned and how much you remember.",
      why: "Seeing progress keeps you coming back.",
      href: "/progress",
      action: "See progress",
    },
  ];
}

export const DAILY_ROUTINE = [
  "Review your cards (about 5 minutes).",
  "Talk with Lotl (5 to 10 minutes).",
  "Try one extra activity: the street, speaking practice or a quiz.",
];

export const TIPS = [
  "Tap any word in Lotl's replies to save it as a flashcard.",
  "Translation and reading help can be switched on or off at the top of the chat.",
  "Guided mode suggests easy replies when you do not know what to say.",
  "Little and often beats long and rare. Ten minutes every day is better than two hours on Sunday.",
];
