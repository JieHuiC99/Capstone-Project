import { fireEvent, render, screen } from "@testing-library/react-native";

import { QuestCard } from "../quest-card";
import { addKey, CAFE_QUESTS, questStatus, STREET_QUESTS } from "../quests";

describe("FR-WORLD mini quests (14 Dec)", () => {
  test("the same thing twice counts once; different things add up to the goal", () => {
    let p = addKey({}, "words", "menu");
    p = addKey(p, "words", "menu");
    expect(questStatus(CAFE_QUESTS, p)[0]).toMatchObject({ count: 1, goal: 3, done: false });
    p = addKey(addKey(p, "words", "cup"), "words", "door");
    expect(questStatus(CAFE_QUESTS, p)[0]).toMatchObject({ count: 3, done: true });
  });

  test("addKey returns the same object when nothing changed (no needless re-render)", () => {
    const p = addKey({}, "order", "1");
    expect(addKey(p, "order", "1")).toBe(p);
  });

  test("a count never goes past its goal and unknown quests stay at zero", () => {
    let p = {};
    for (const k of ["a", "b", "c", "d", "e"]) p = addKey(p, "words", k);
    const status = questStatus(STREET_QUESTS, p);
    expect(status[0].count).toBe(3);
    expect(status.slice(1).every((s) => s.count === 0 && !s.done)).toBe(true);
  });

  test("the card lists the quests, shows the next hint and ticks finished ones", async () => {
    const p = addKey({}, "words", "menu");
    await render(<QuestCard items={questStatus(CAFE_QUESTS, p)} />);
    expect(screen.getByText("Quests 0/4")).toBeTruthy();
    expect(screen.queryByText(/Learn 3 words/)).toBeNull(); // a narrow screen starts folded
    await fireEvent.press(screen.getByTestId("quest-card-toggle"));
    expect(screen.getByText(/Learn 3 words/)).toBeTruthy();
    expect(screen.getByText("Click or tap things around the café to see their words.")).toBeTruthy();
    expect(screen.queryByText(/Walk up to the person behind the counter/)).toBeNull(); // only the next hint
  });

  test("finishing every quest says so, and the header folds the list away", async () => {
    let p = {};
    for (const k of ["a", "b", "c"]) p = addKey(p, "words", k);
    for (const id of ["barista", "drill", "order"]) p = addKey(p, id, "1");
    await render(<QuestCard items={questStatus(CAFE_QUESTS, p)} />);
    expect(screen.getByText("All quests done!")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("quest-card-toggle"));
    expect(screen.getByText("Say hello to the barista")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("quest-card-toggle"));
    expect(screen.queryByText("Say hello to the barista")).toBeNull();
  });
});
