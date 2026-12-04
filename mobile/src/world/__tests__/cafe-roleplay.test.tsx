import { render, screen } from "@testing-library/react-native";

import RoleplayScreen from "@/app/roleplay/[id]";
import { getConversation, type Conversation } from "@/lib/chat";
import { cafeProgress, cafeWords, glAvailable, isCafeScenario } from "@/world/cafe-state";

const mockCanvas = jest.fn();

jest.mock("expo-router", () => ({
  router: { navigate: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: "7" }),
}));
jest.mock("@/lib/api", () => ({ errorMessage: (e: Error) => e.message }));
jest.mock("@/lib/chat", () => ({ getConversation: jest.fn() }));
jest.mock("@/components/conversation-view", () => {
  const { Text: T } = jest.requireActual("react-native");
  return { ConversationView: () => <T>conversation</T> };
});
// No GPU in jest: the canvas is a stub that can be told to fail like a missing GL context.
jest.mock("@react-three/fiber", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Canvas: () => {
      mockCanvas();
      return <View testID="cafe-canvas" />;
    },
  };
});
jest.mock("@/world/cafe", () => ({ CafeScene: () => null }));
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
      {
        role: "assistant",
        text: "いらっしゃいませ。",
        model: "fsm",
        latency_ms: 0,
        filter: "pass",
        created_at: "",
      },
    ],
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

describe("FR-RP-01 café roleplay in 3D", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCanvas.mockImplementation(() => undefined);
    (glAvailable as jest.Mock).mockReturnValue(true);
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  test.each(["cafe-order", "zh-cafe-order"])("%s renders the 3D café above the conversation", async (slug) => {
    (getConversation as jest.Mock).mockResolvedValue(conversation(slug));
    await render(<RoleplayScreen />);
    expect(await screen.findByText("conversation")).toBeTruthy();
    expect(screen.getByTestId("cafe-world")).toBeTruthy();
    expect(screen.getByTestId("cafe-canvas")).toBeTruthy();
  });

  test("other scenarios keep the 2D screen", async () => {
    (getConversation as jest.Mock).mockResolvedValue(conversation("station-tickets"));
    await render(<RoleplayScreen />);
    expect(await screen.findByText("conversation")).toBeTruthy();
    expect(screen.queryByTestId("cafe-world")).toBeNull();
  });

  test("a canvas error falls back to the 2D roleplay", async () => {
    mockCanvas.mockImplementation(() => {
      throw new Error("Error creating WebGL context.");
    });
    (getConversation as jest.Mock).mockResolvedValue(conversation("cafe-order"));
    await render(<RoleplayScreen />);
    expect(await screen.findByText("conversation")).toBeTruthy();
    expect(screen.queryByTestId("cafe-world")).toBeNull();
    expect(console.warn).toHaveBeenCalled();
  });

  test("without WebGL the café starts in 2D and never mounts a canvas", async () => {
    (glAvailable as jest.Mock).mockReturnValue(false);
    (getConversation as jest.Mock).mockResolvedValue(conversation("cafe-order"));
    await render(<RoleplayScreen />);
    expect(await screen.findByText("conversation")).toBeTruthy();
    expect(screen.queryByTestId("cafe-world")).toBeNull();
    expect(mockCanvas).not.toHaveBeenCalled();
  });
});

describe("café scene state", () => {
  test("recognises the café slugs only", () => {
    expect(["cafe-order", "zh-cafe-order", "ko-cafe-order", "en-cafe-order"].every(isCafeScenario)).toBe(true);
    expect(isCafeScenario("station-tickets")).toBe(false);
    expect(isCafeScenario("cafe-order-extra")).toBe(false);
    expect(isCafeScenario(undefined)).toBe(false);
  });

  test("Lotl is at the counter to be greeted and to pay, at the table otherwise", () => {
    expect(cafeProgress(conversation("cafe-order")).spot).toBe("counter");
    expect(cafeProgress(conversation("cafe-order", { state: "order_drink" })).spot).toBe("table");
    expect(cafeProgress(conversation("cafe-order", { state: "pay" })).spot).toBe("counter");
    const done = cafeProgress(conversation("cafe-order", { state: "done", completed_at: "now" }));
    expect(done).toEqual({ spot: "table", partnerTurns: 1, completed: true });
  });

  test("tappable words follow the scenario language", () => {
    expect(cafeWords("cafe-order").cup.expression).toBe("コーヒー");
    expect(cafeWords("zh-cafe-order").cake.expression).toBe("蛋糕");
    expect(cafeWords("ko-cafe-order").menu.expression).toBe("메뉴");
  });
});
