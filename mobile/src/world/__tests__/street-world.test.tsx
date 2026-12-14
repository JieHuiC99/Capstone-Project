import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import StreetScreen from "@/app/street";
import { listScenarios, startScenario } from "@/lib/chat";
import { glAvailable } from "@/world/cafe-state";

jest.setTimeout(20_000);

const mockCanvasProps: Record<string, unknown>[] = [];
const mockCanvasFails = { on: false };
const mockFeatures = { speech_input: false };
const mockProfile = { target_language: "ja" };
const mockFocus = { focused: true };
let mockNear: string | null = null;
const mockWindow = { width: 1280, height: 720, scale: 1, fontScale: 1 };
const mockScreenOptions: Record<string, unknown>[] = [];

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useIsFocused: () => mockFocus.focused,
  Stack: {
    Screen: ({ options }: { options: Record<string, unknown> }) => {
      mockScreenOptions.push(options);
      return null;
    },
  },
}));
jest.mock("@/lib/api", () => ({ errorMessage: (e: Error) => e.message }));
jest.mock("@/lib/chat", () => ({ listScenarios: jest.fn(), startScenario: jest.fn(), addWord: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/providers/profile-provider", () => ({
  useProfile: () => ({ profile: mockProfile }),
  useOptionalProfile: () => ({ profile: mockProfile }),
}));
// No GPU in jest: the canvas renders its (mocked) children, or fails like a missing GL context.
jest.mock("@react-three/fiber", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Canvas: ({ children, ...props }: { children: React.ReactNode }) => {
      mockCanvasProps.push(props);
      if (mockCanvasFails.on) throw new Error("no WebGL context");
      return <View testID="street-canvas">{children}</View>;
    },
    useThree: () => ({ camera: { fov: 70, updateProjectionMatrix: jest.fn() }, size: { width: 1280, height: 720 } }),
  };
});
jest.mock("@/world/street/street-scene", () => ({
  StreetScene: ({ onFirstFrame }: { onFirstFrame: () => void }) => {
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
jest.mock("@/world/street/life", () => ({ HeldItem: () => null, REAL_SHADOWS: false }));
jest.mock("@/world/cafe/models", () => ({ preloadModels: jest.fn() }));
jest.mock("@/lib/features", () => ({ useFeatures: () => mockFeatures }));
jest.mock("@/lib/speech", () => ({
  LOCALES: { ja: "ja-JP", ko: "ko-KR" },
  speakIn: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@/lib/voice", () => ({ listSentences: jest.fn(() => Promise.resolve([])), practise: jest.fn() }));
jest.mock("@/hooks/use-voice-recorder", () => ({
  useVoiceRecorder: () => ({ isRecording: false, isBusy: false, seconds: 0, level: 0, error: null, toggle: jest.fn() }),
}));
jest.mock("@/world/cafe-state", () => ({
  ...jest.requireActual("@/world/cafe-state"),
  glAvailable: jest.fn(() => true),
}));

describe("FR-WORLD-01 Lotl Street", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCanvasProps.length = 0;
    mockScreenOptions.length = 0;
    mockCanvasFails.on = false;
    mockNear = null;
    mockProfile.target_language = "ja";
    mockFocus.focused = true;
    (glAvailable as jest.Mock).mockReturnValue(true);
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  test("opens full screen in landscape with its own back button", async () => {
    await render(<StreetScreen />);
    expect(await screen.findByTestId("street-world")).toBeTruthy();
    expect(mockScreenOptions.at(-1)).toMatchObject({ orientation: "landscape", headerShown: false });
    await fireEvent.press(screen.getByLabelText("Leave the street"));
    expect(router.back).toHaveBeenCalled();
  });

  test("stops drawing while the café is open on top, and keeps its place", async () => {
    mockFocus.focused = false;
    await render(<StreetScreen />);
    await screen.findByTestId("street-world");
    expect(mockCanvasProps.at(-1)).toMatchObject({ frameloop: "never" });
  });

  test.each([
    ["no WebGL", () => (glAvailable as jest.Mock).mockReturnValue(false)],
    ["a canvas error", () => (mockCanvasFails.on = true)],
  ])("with %s it offers the café roleplay instead", async (_, arrange) => {
    arrange();
    await render(<StreetScreen />);
    expect(await screen.findByText("Lotl Street needs 3D graphics")).toBeTruthy();
    await fireEvent.press(screen.getByText("Open the café roleplay"));
    expect(router.replace).toHaveBeenCalledWith("/roleplay?start=cafe");
  });
});

describe("FR-WORLD-05 the café door", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNear = "cafe-door";
    mockProfile.target_language = "ja";
    mockFocus.focused = true;
    mockCanvasFails.on = false;
    (glAvailable as jest.Mock).mockReturnValue(true);
  });

  test("walking up to the door and going in starts the café roleplay", async () => {
    (listScenarios as jest.Mock).mockResolvedValue([{ id: 3, slug: "cafe-order", title: "Café", level: "N5", description: "", version: 2 }]);
    (startScenario as jest.Mock).mockResolvedValue({ id: 41 });
    await render(<StreetScreen />);
    await fireEvent.press(await screen.findByText("Go into Lotl's café"));
    expect(startScenario).toHaveBeenCalledWith(3);
    expect(router.push).toHaveBeenCalledWith({ pathname: "/roleplay/[id]", params: { id: "41" } });
  });

  test("a course without a café says so and stays on the street", async () => {
    (listScenarios as jest.Mock).mockResolvedValue([]);
    await render(<StreetScreen />);
    await fireEvent.press(await screen.findByText("Go into Lotl's café"));
    expect(await screen.findByText("The café is closed for this course.")).toBeTruthy();
    expect(startScenario).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("FR-WORLD-04 passers-by drills", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFocus.focused = true;
    mockCanvasFails.on = false;
    (glAvailable as jest.Mock).mockReturnValue(true);
  });

  test("the passer-by is asked the way, and a typed answer is checked", async () => {
    mockNear = "passerby";
    mockProfile.target_language = "ja";
    await render(<StreetScreen />);
    await fireEvent.press(await screen.findByText("Talk to a passer-by"));
    expect(screen.getByText("駅はどこですか。")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Type it"), "駅はどこですか");
    await fireEvent.press(screen.getByText("Check"));
    expect(await screen.findByText("Nice! That's it.")).toBeTruthy();
  });

  test("the drills follow the learner's course", async () => {
    mockNear = "shopkeeper";
    mockProfile.target_language = "ko";
    await render(<StreetScreen />);
    await fireEvent.press(await screen.findByText("Talk to the shopkeeper"));
    expect(screen.getByText("이거 얼마예요?")).toBeTruthy();
  });
});

describe("street hotbar (13 Dec)", () => {
  test("tapping an item holds it and shows its word; tapping again puts it away", async () => {
    (glAvailable as jest.Mock).mockReturnValue(true);
    mockProfile.target_language = "ja";
    await render(<StreetScreen />);
    await fireEvent.press(await screen.findByTestId("hotbar-wallet"));
    expect(screen.getByText("財布")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("hotbar-wallet"));
    expect(screen.queryByText("財布")).toBeNull();
  });
});
