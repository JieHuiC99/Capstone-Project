// 15 Dec: learners are told they can type in their own language when they do not know the words.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

import { NATIVE_TIP_KEY, NativeTip } from "../native-tip";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("the type-it-in-your-own-language tip", () => {
  test("test_FR_CHAT_13_tells_the_learner_they_can_type_in_english", async () => {
    await render(<NativeTip language="ja" languageName="Japanese" used={false} />);
    expect(await screen.findByText(/Type it in English .* say it in Japanese for you/)).toBeTruthy();
  });

  test("test_FR_CHAT_13_dismissing_it_is_remembered", async () => {
    await render(<NativeTip language="ko" languageName="Korean" used={false} />);
    await act(async () => {
      await fireEvent.press(await screen.findByLabelText("Hide this tip"));
    });
    expect(screen.queryByTestId("native-tip")).toBeNull();
    expect(await AsyncStorage.getItem(NATIVE_TIP_KEY)).toBe("1");
  });

  test("test_FR_CHAT_13_it_goes_away_once_the_learner_has_used_it", async () => {
    await render(<NativeTip language="ja" languageName="Japanese" used />);
    expect(screen.queryByTestId("native-tip")).toBeNull();
    await act(async () => {});
    expect(await AsyncStorage.getItem(NATIVE_TIP_KEY)).toBe("1");
  });

  test("test_FR_CHAT_13_it_is_not_offered_where_the_server_cannot_tell_the_languages_apart", async () => {
    await render(<NativeTip language="en" languageName="English" used={false} />);
    await act(async () => {});
    expect(screen.queryByTestId("native-tip")).toBeNull();
  });
});
