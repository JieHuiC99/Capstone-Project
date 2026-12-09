// Phase 1.1: a full-screen 3D world switches off the laptop 90 % page zoom while it is open.
import { render } from "@testing-library/react-native";
import { Platform } from "react-native";

import { FULL_SCALE_CLASS, useFullScalePage } from "../use-full-scale-page";

function World() {
  useFullScalePage();
  return null;
}

const classes = new Set<string>();
const realOS = Platform.OS;

beforeAll(() => {
  Object.defineProperty(Platform, "OS", { configurable: true, get: () => "web" });
  (globalThis as { document?: unknown }).document = {
    documentElement: {
      classList: {
        add: (c: string) => classes.add(c),
        remove: (c: string) => classes.delete(c),
      },
    },
  };
});

afterAll(() => {
  Object.defineProperty(Platform, "OS", { configurable: true, get: () => realOS });
  delete (globalThis as { document?: unknown }).document;
});

test("test_FR_WORLD_full_scale_class_is_set_while_a_world_is_open", async () => {
  const view = await render(<World />);
  expect(classes.has(FULL_SCALE_CLASS)).toBe(true);
  await view.unmount();
  expect(classes.has(FULL_SCALE_CLASS)).toBe(false);
});

test("test_FR_WORLD_two_worlds_keep_full_scale_until_both_close", async () => {
  const a = await render(<World />);
  const b = await render(<World />);
  await a.unmount();
  expect(classes.has(FULL_SCALE_CLASS)).toBe(true);
  await b.unmount();
  expect(classes.has(FULL_SCALE_CLASS)).toBe(false);
});
