import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import RoleplayScreen from "@/app/roleplay/[id]";
import { getConversation, translateMessage, type Conversation } from "@/lib/chat";
import { withLineMeanings } from "@/lib/roleplay-guide";
import { speakLearning } from "@/lib/speech";
import { practise } from "@/lib/voice";
import { cafeProgress, cafeWords, glAvailable, isCafeScenario } from "@/world/cafe-state";

const mockCanvas = jest.fn();
const mockFeatures = { speech_input: false };
let mockNear: string | null = null;
const mockWindow = { width: 400, height: 800, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
const mockScreenOptions: Record<string, unknown>[] = [];
const mockFill = jest.fn();
let mockOnTake: ((take: { uri: string; stoppedAt: number }) => Promise<void>) | null = null;

jest.mock("expo-router", () => ({
  router: { navigate: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: "7" }),
  Stack: {
    Screen: ({ options }: { options: Record<string, unknown> }) => {
      mockScreenOptions.push(options);
      return null;
    },
  },
}));
const mockUpdate = jest.fn(() => Promise.resolve());
let mockShowTranslation = true;
jest.mock("@/providers/profile-provider", () => ({
  useProfile: () => ({
    profile: { target_language: "ja", show_translation: mockShowTranslation },
    update: mockUpdate,
  }),
}));
jest.mock("@/lib/api", () => ({ errorMessage: (e: Error) => e.message }));
jest.mock("@/lib/chat", () => ({
  getConversation: jest.fn(),
  translateMessage: jest.fn(() => Promise.resolve({ index: 0, translation: "Welcome (translated)." })),
}));
jest.mock("@/components/conversation-view", () => {
  const { Text } = jest.requireActual("react-native");
  const { View } = jest.requireActual("react-native");
  return {
    ConversationView: ({
      conversation,
      showTranslation,
      header,
      suggestions,
    }: {
      conversation: { transcript: { translation?: string }[] };
      showTranslation?: boolean;
      header?: React.ReactNode;
      suggestions?: (fill: (text: string) => void) => React.ReactNode;
    }) => (
      <View>
        <Text>conversation</Text>
        {showTranslation
          ? conversation.transcript.map((m, i) => (m.translation ? <Text key={i}>{m.translation}</Text> : null))
          : null}
        {header}
        {suggestions?.(mockFill)}
      </View>
    ),
  };
});
// No GPU in jest: the canvas renders its (mocked) children, or fails like a missing GL context.
jest.mock("@react-three/fiber", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Canvas: ({ children }: { children: React.ReactNode }) => {
      mockCanvas();
      return <View testID="cafe-canvas">{children}</View>;
    },
    useThree: () => ({ camera: { fov: 70, updateProjectionMatrix: jest.fn() }, size: { width: 800, height: 400 } }),
  };
});
jest.mock("@/world/cafe/cafe-scene", () => ({
  CafeScene: ({ onFirstFrame }: { onFirstFrame: () => void }) => {
    const { useEffect: effect } = jest.requireActual("react");
    effect(() => onFirstFrame(), [onFirstFrame]);
    return null;
  },
}));
jest.mock("@/world/cafe/player", () => ({
  Player: ({ onNearNpc }: { onNearNpc: (id: string | null) => void }) => {
    const { useEffect: effect } = jest.requireActual("react");
    effect(() => onNearNpc(mockNear), [onNearNpc]);
    return null;
  },
}));
jest.mock("@/world/cafe/models", () => ({ preloadModels: jest.fn() }));
jest.mock("@/lib/features", () => ({ useFeatures: () => mockFeatures }));
jest.mock("@/lib/speech", () => ({
  LOCALES: { ja: "ja-JP" },
  speakIn: jest.fn(() => Promise.resolve(true)),
  speakLearning: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@/lib/voice", () => ({
  listSentences: jest.fn(() =>
    Promise.resolve([{ id: 17, level: "N5", text: "すみません、もう一度お願いします。", meaning: "" }]),
  ),
  practise: jest.fn(),
}));
jest.mock("@/hooks/use-voice-recorder", () => ({
  useVoiceRecorder: (onTake: typeof mockOnTake) => {
    mockOnTake = onTake;
    return { toggle: jest.fn(), isRecording: false, isBusy: false, seconds: 0, error: null };
  },
}));
jest.mock("@/world/cafe-state", () => ({
  ...jest.requireActual("@/world/cafe-state"),
  glAvailable: jest.fn(() => true),
}));

function conversation(slug: string, overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: 7,
    mode: "roleplay",
    scenario: { id: 1, slug, title: "Café", level: "A1", description: "", version: 1 },
    state: "greet",
    completed_at: null,
    transcript: [
      { role: "assistant", text: "いらっしゃいませ。", model: "fsm", latency_ms: 0, filter: "pass", created_at: "" },
    ],
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

const PAY_GUIDE = {
  line_meaning: "Here is your bill.",
  goal: "Say how you will pay: card or cash",
  step: 6,
  steps: 6,
  examples: [
    { text: "カードでお願いします。", meaning: "By card, please." },
    { text: "現金で。", meaning: "In cash." },
  ],
  line: "お会計はこちらです。",
  redirect: "すみません、カードですか、現金ですか。",
  redirect_meaning: "Sorry, card or cash?",
};

const GUIDED = {
  role: "assistant" as const,
  text: "いらっしゃいませ。何名様ですか。",
  model: "script",
  latency_ms: 0,
  filter: "authored",
  created_at: "",
  state: "greet",
  hint: "Say how many people you are, e.g. 一人です。",
  line_meaning: "Welcome! How many people are in your group?",
  goal: "Say how many people you are",
  step: 1,
  steps: 6,
  examples: [
    { text: "一人です。", meaning: "I'm on my own (one person)." },
    { text: "二人です。", meaning: "We're two people." },
  ],
  guides: { pay: PAY_GUIDE },
};

async function open(slug = "cafe-order") {
  (getConversation as jest.Mock).mockResolvedValue(conversation(slug));
  await render(<RoleplayScreen />);
}

describe("FR-RP-01 café roleplay as a first-person 3D café", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCanvas.mockImplementation(() => undefined);
    mockFeatures.speech_input = false;
    mockNear = null;
    mockShowTranslation = true;
    mockScreenOptions.length = 0;
    Object.assign(mockWindow, { width: 400, height: 800 });
    (glAvailable as jest.Mock).mockReturnValue(true);
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(console, "log").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  test.each(["cafe-order", "zh-cafe-order"])("%s opens the 3D café, not the chat", async (slug) => {
    await open(slug);
    expect(await screen.findByTestId("cafe-world")).toBeTruthy();
    expect(screen.getByTestId("cafe-canvas")).toBeTruthy();
    expect(screen.queryByText("conversation")).toBeNull();
  });

  test("the café turns the phone to landscape without a header, and has its own back button", async () => {
    await open();
    await screen.findByTestId("cafe-world");
    expect(mockScreenOptions.at(-1)).toEqual({ orientation: "landscape", headerShown: false });
    await fireEvent.press(screen.getByText("Back to the street"));
    expect(router.back).toHaveBeenCalled();
  });

  test("the barista says her latest line when the learner talks to her, once per visit", async () => {
    mockNear = "barista";
    await open();
    await fireEvent.press(await screen.findByText("Talk to the barista"));
    expect(speakLearning).toHaveBeenCalledTimes(1);
    expect(speakLearning).toHaveBeenCalledWith("いらっしゃいませ。");
    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(screen.getByText("Talk to the barista"));
    expect(speakLearning).toHaveBeenCalledTimes(2);
  });

  test("the barista sheet has a way back to the street", async () => {
    mockNear = "barista";
    await open();
    await fireEvent.press(await screen.findByText("Talk to the barista"));
    await fireEvent.press(screen.getByTestId("barista-leave"));
    expect(router.back).toHaveBeenCalled();
  });

  test("ordering is guided: step and goal, the line's meaning, and phrases to say", async () => {
    (glAvailable as jest.Mock).mockReturnValue(false);
    (getConversation as jest.Mock).mockResolvedValue(conversation("cafe-order", { transcript: [GUIDED] }));
    await render(<RoleplayScreen />);
    expect(await screen.findByText("Step 1 of 6: Say how many people you are")).toBeTruthy();
    expect(screen.getByText("Welcome! How many people are in your group?")).toBeTruthy();
    expect(translateMessage).not.toHaveBeenCalled(); // authored: instant, no model
    expect(screen.getByText("You could say:")).toBeTruthy();
    expect(screen.getByText("We're two people.")).toBeTruthy();
    expect(screen.queryByText("Tip")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Say 二人です。, We're two people."));
    expect(speakLearning).toHaveBeenCalledWith("二人です。");
    expect(mockFill).toHaveBeenCalledWith("二人です。");
  });

  test("a later line finds its guide by state in the opening's guides", async () => {
    (glAvailable as jest.Mock).mockReturnValue(false);
    const later = {
      role: "assistant" as const,
      text: "お会計はこちらです。",
      model: "script",
      latency_ms: 0,
      filter: "authored",
      created_at: "",
      state: "pay",
      hint: "Say how you will pay",
    };
    (getConversation as jest.Mock).mockResolvedValue(
      conversation("cafe-order", {
        state: "pay",
        transcript: [GUIDED, { role: "user", text: "はい。", created_at: "" } as never, later],
      }),
    );
    await render(<RoleplayScreen />);
    expect(await screen.findByText("Step 6 of 6: Say how you will pay: card or cash")).toBeTruthy();
    expect(screen.getByText("Here is your bill.")).toBeTruthy();
    expect(screen.getByText("In cash.")).toBeTruthy();
  });

  test("test_FR_CHAT_11_the_barista_shows_translations_with_switches_in_her_sheet", async () => {
    mockNear = "barista";
    await open(); // an older conversation without a guide: translated by the server
    await fireEvent.press(await screen.findByText("Talk to the barista"));
    expect(await screen.findByText("Welcome (translated).")).toBeTruthy();
    expect(translateMessage).toHaveBeenCalledWith(7, 0);
    await fireEvent.press(screen.getByText("Translation"));
    expect(mockUpdate).toHaveBeenCalledWith({ show_translation: false });
    await fireEvent.press(screen.getByText("Romaji"));
    expect(mockUpdate).toHaveBeenCalledWith({ romanization: { ja: true } });
  });

  test("test_FR_CHAT_11_translation_off_hides_the_baristas_meanings", async () => {
    mockShowTranslation = false;
    mockNear = "barista";
    (getConversation as jest.Mock).mockResolvedValue(conversation("cafe-order", { transcript: [GUIDED] }));
    await render(<RoleplayScreen />);
    await fireEvent.press(await screen.findByText("Talk to the barista"));
    expect(screen.queryByText("Welcome! How many people are in your group?")).toBeNull();
    expect(translateMessage).not.toHaveBeenCalled();
  });

  test("test_FR_CHAT_11_a_repeated_question_shows_its_own_meaning", () => {
    // The server sends the state's line_meaning even when the barista asks again.
    const again = { ...GUIDED, text: PAY_GUIDE.redirect, state: "pay", line_meaning: "Here is your bill.", guides: undefined };
    const shown = withLineMeanings(conversation("cafe-order", { transcript: [GUIDED, again] }));
    expect(shown.transcript[1]).toMatchObject({ translation: "Sorry, card or cash?" });
    // The opening's own state is not in this fixture's guides, so its line_meaning is used.
    expect(shown.transcript[0]).toMatchObject({ translation: "Welcome! How many people are in your group?" });
  });

  test("the 2D fallback goes back to portrait with the header", async () => {
    (glAvailable as jest.Mock).mockReturnValue(false);
    await open();
    await screen.findByText("conversation");
    expect(mockScreenOptions.at(-1)).toEqual({ orientation: "portrait", headerShown: true });
  });

  test("in landscape the conversation opens as a panel down the right side", async () => {
    Object.assign(mockWindow, { width: 844, height: 390 });
    mockNear = "barista";
    await open();
    await fireEvent.press(await screen.findByText("Talk to the barista"));
    expect(screen.getByTestId("barista-sheet")).toHaveStyle({ width: "55%", top: 0 });
  });

  test("other scenarios keep the 2D screen", async () => {
    await open("station-tickets");
    expect(await screen.findByText("conversation")).toBeTruthy();
    expect(screen.queryByTestId("cafe-world")).toBeNull();
  });

  test("a canvas or model error falls back to the 2D roleplay", async () => {
    mockCanvas.mockImplementation(() => {
      throw new Error("Error creating WebGL context.");
    });
    await open();
    expect(await screen.findByText("conversation")).toBeTruthy();
    expect(screen.queryByTestId("cafe-world")).toBeNull();
    expect(console.warn).toHaveBeenCalled();
  });

  test("without WebGL the café starts in 2D and never mounts a canvas", async () => {
    (glAvailable as jest.Mock).mockReturnValue(false);
    await open();
    expect(await screen.findByText("conversation")).toBeTruthy();
    expect(mockCanvas).not.toHaveBeenCalled();
  });

  test("talking to the barista opens the roleplay conversation, and closing returns to the café", async () => {
    mockNear = "barista";
    await open();
    await fireEvent.press(await screen.findByText("Talk to the barista"));
    expect(screen.getByTestId("barista-sheet")).toBeTruthy();
    expect(screen.getByText("conversation")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Close"));
    expect(screen.queryByText("conversation")).toBeNull();
    expect(screen.getByText("Talk to the barista")).toBeTruthy();
  });

  test("no Talk button when nobody is in range", async () => {
    await open();
    await screen.findByTestId("cafe-world");
    expect(screen.queryByTestId("cafe-talk")).toBeNull();
  });

  test("a customer's drill checks a typed answer when speech input is off", async () => {
    mockNear = "ken";
    await open();
    await fireEvent.press(await screen.findByText("Talk to Ken"));
    expect(screen.getByText("すみません、もう一度お願いします。")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Type it"), "すみません もう一度お願いします");
    await fireEvent.press(screen.getByText("Check"));
    expect(await screen.findByText("Nice! That's it.")).toBeTruthy();
  });

  test("a customer's drill scores a recording with the practice-sentence scorer", async () => {
    mockFeatures.speech_input = true;
    mockNear = "ken";
    (practise as jest.Mock).mockResolvedValue({ score: 86, transcript: "すみませんもう一度お願いします" });
    await open();
    await fireEvent.press(await screen.findByText("Talk to Ken"));
    expect(await screen.findByLabelText("Or type it")).toBeTruthy(); // speech offered first
    await act(async () => {
      await mockOnTake?.({ uri: "file:///take.m4a", stoppedAt: 0 });
    });
    expect(practise).toHaveBeenCalledWith(17, "file:///take.m4a");
    expect(await screen.findByText("Score 86")).toBeTruthy();
    expect(screen.getByText("Nice! That's it.")).toBeTruthy();
  });
});

describe("café words and progress", () => {
  test("recognises the café slugs only", () => {
    expect(["cafe-order", "zh-cafe-order", "ko-cafe-order", "en-cafe-order"].every(isCafeScenario)).toBe(true);
    expect(isCafeScenario("station-tickets")).toBe(false);
    expect(isCafeScenario("cafe-order-extra")).toBe(false);
    expect(isCafeScenario(undefined)).toBe(false);
  });

  test("progress counts partner replies and completion", () => {
    expect(cafeProgress(conversation("cafe-order"))).toEqual({ partnerTurns: 1, completed: false });
    expect(cafeProgress(conversation("cafe-order", { completed_at: "now" })).completed).toBe(true);
  });

  test("every object has a word in each café language", () => {
    for (const slug of ["cafe-order", "zh-cafe-order", "ko-cafe-order", "en-cafe-order"]) {
      for (const word of Object.values(cafeWords(slug))) {
        expect(word.expression).toBeTruthy();
        expect(word.meaning).toBeTruthy();
      }
    }
    expect(cafeWords("cafe-order").coffee.expression).toBe("コーヒー");
    expect(cafeWords("zh-cafe-order").cake.expression).toBe("蛋糕");
    expect(cafeWords("en-cafe-order").chair.meaning).toBe("kerusi");
  });
});
