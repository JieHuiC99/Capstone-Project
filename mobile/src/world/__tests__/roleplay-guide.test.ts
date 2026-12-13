import type { Message, RoleplayGuide } from "@/lib/chat";
import { currentGuide } from "@/lib/roleplay-guide";

const partner = (text: string, extra: object = {}): Message => ({
  role: "assistant",
  text,
  model: "script",
  latency_ms: 0,
  filter: "authored",
  created_at: "",
  ...extra,
});

const DRINK: RoleplayGuide = {
  line_meaning: "What would you like to drink?",
  goal: "Order a drink",
  step: 2,
  steps: 5,
  examples: [{ text: "커피 주세요.", meaning: "Coffee, please." }],
  line: "뭐 드릴까요?",
  redirect: "죄송해요. 뭐 드릴까요?",
  redirect_meaning: "Sorry, what can I get you?",
};

const opening = partner("어서 오세요.", {
  state: "greet",
  line_meaning: "Welcome!",
  goal: "Say how many people you are",
  step: 1,
  steps: 5,
  examples: [{ text: "두 명이에요.", meaning: "Two people." }],
  guides: { order_drink: DRINK },
});
const learner = { role: "user", text: "두 명이에요.", created_at: "" } as unknown as Message;

describe("FR-RP-01 guided roleplay: the guide for the partner's latest line", () => {
  test("the opening carries its own guide", () => {
    expect(currentGuide([opening])).toEqual({
      goal: "Say how many people you are",
      step: 1,
      steps: 5,
      meaning: "Welcome!",
      examples: [{ text: "두 명이에요.", meaning: "Two people." }],
    });
  });

  test("a later line is looked up by state, with the meaning of its line", () => {
    const guide = currentGuide([opening, learner, partner("뭐 드릴까요?", { state: "order_drink" })]);
    expect(guide).toMatchObject({ goal: "Order a drink", step: 2, meaning: "What would you like to drink?" });
  });

  test("a redirect shows the redirect's meaning; an unknown reply shows none", () => {
    const redirect = currentGuide([opening, learner, partner("죄송해요. 뭐 드릴까요?", { state: "order_drink" })]);
    expect(redirect?.meaning).toBe("Sorry, what can I get you?");
    const other = currentGuide([opening, learner, partner("네!", { state: "order_drink" })]);
    expect(other?.meaning).toBe("");
    expect(other?.goal).toBe("Order a drink");
  });

  test("no guide for scenarios without one", () => {
    expect(currentGuide([partner("いらっしゃいませ。", { state: "greet" })])).toBeNull();
    expect(currentGuide([])).toBeNull();
  });
});
