// Phase 6 (FR-READ-01): every story has an original picture, and HeroBand lays out a screen top.
import { fireEvent, render, screen } from "@testing-library/react-native";

import { HeroBand } from "../ui";
import { ART_KEYS, hasStoryArt, StoryArt } from "../story-art";
import { HORIZON, MOTIFS, SCENES } from "../story-art-data";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// Node's own file reading (the app has no Node typings): the real texts.json files are the test data.
declare const __dirname: string;
const fs = require("fs") as { readFileSync(file: string, encoding: string): string };
const path = require("path") as { resolve(...parts: string[]): string; join(...parts: string[]): string };
// The picture is decorative, so it is hidden from screen readers (and from default queries).
const HIDDEN = { includeHiddenElements: true };
const CONTENT = path.resolve(__dirname, "../../../../backend/content");
type Story = { id: string; art?: string };
const stories = (code: string): Story[] =>
  JSON.parse(fs.readFileSync(path.join(CONTENT, code, "texts.json"), "utf8")).texts;
const ALL = ["ja", "ko", "zh", "en"].flatMap((code) => stories(code).map((s) => ({ code, ...s })));

describe("story art", () => {
  test("test_FR_READ_01_every_story_in_every_course_has_a_picture", () => {
    expect(ALL.length).toBeGreaterThanOrEqual(31);
    for (const s of ALL) {
      expect(hasStoryArt(s.art)).toBe(true);
    }
  });

  test("test_FR_READ_01_no_picture_is_left_unused_or_shared", () => {
    const used = ALL.map((s) => s.art);
    expect(new Set(used).size).toBe(used.length); // one picture per story
    expect([...ART_KEYS].sort()).toEqual([...used].sort()); // and no spare drawings
  });

  test("test_FR_READ_01_scenes_only_use_motifs_that_exist_and_stay_in_frame", () => {
    for (const [key, scene] of Object.entries(SCENES)) {
      expect(scene.items.length).toBeGreaterThanOrEqual(3);
      for (const item of scene.items) {
        expect(MOTIFS[item.m]).toBeDefined();
        expect(item.x).toBeGreaterThanOrEqual(0);
        expect(item.x + 40 * item.s).toBeLessThanOrEqual(206); // 200 wide, a motif may overhang a little
        expect(item.y ?? 0).toBeGreaterThanOrEqual(0);
        expect((item.y ?? 0) + 40 * item.s).toBeLessThanOrEqual(HORIZON + 12);
      }
      expect(key).toMatch(/^[a-z]+-(ja|ko|zh|en)$/);
    }
  });

  test("test_FR_READ_01_a_known_key_renders_and_an_unknown_one_does_not", async () => {
    await render(<StoryArt art="day-ja" testID="art" />);
    expect(screen.getByTestId("art", HIDDEN)).toBeTruthy();
    await screen.unmount();
    await render(<StoryArt art="nope" testID="art" />);
    expect(screen.queryByTestId("art", HIDDEN)).toBeNull();
    expect(hasStoryArt(undefined)).toBe(false);
  });
});

describe("HeroBand", () => {
  test("shows the eyebrow, title and one-line explanation", async () => {
    await render(<HeroBand eyebrow="Read & mine" title="Learn words" body="Pick a story." />);
    expect(screen.getByText("Read & mine")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Learn words" })).toBeTruthy();
    expect(screen.getByText("Pick a story.")).toBeTruthy();
  });

  test("has no action button unless one is given, and runs it when pressed", async () => {
    const view = await render(<HeroBand title="Exam centre" />);
    expect(screen.queryByLabelText("Start")).toBeNull();
    await view.unmount();
    const onPress = jest.fn();
    await render(<HeroBand title="Exam centre" action={{ title: "Start", onPress }} />);
    await fireEvent.press(screen.getByLabelText("Start"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("takes a picture or Lotl on the right, and children inside the band", async () => {
    await render(
      <HeroBand title="Progress" art={<StoryArt art="day-en" testID="hero-art" />}>
        <></>
      </HeroBand>,
    );
    expect(screen.getByTestId("hero-art", HIDDEN)).toBeTruthy();
  });
});
