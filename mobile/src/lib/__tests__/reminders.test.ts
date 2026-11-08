const scheduled: { date: Date }[] = [];

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async (request: { trigger: { date: Date } }) => {
    scheduled.push({ date: request.trigger.date });
    return "id";
  }),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
}));

import * as Notifications from "expo-notifications";

import { nextReminderTime, scheduleReviewReminder } from "../reminders";

beforeEach(() => {
  scheduled.length = 0;
  jest.clearAllMocks();
});

describe("FR-FSRS-04 reminder timing", () => {
  test("test_FR_FSRS_04_next_time_today_if_still_ahead", () => {
    const from = new Date(2026, 10, 20, 8, 0);
    expect(nextReminderTime("19:30:00", from)).toEqual(new Date(2026, 10, 20, 19, 30));
  });

  test("test_FR_FSRS_04_next_time_tomorrow_if_already_passed", () => {
    const from = new Date(2026, 10, 20, 21, 0);
    expect(nextReminderTime("19:30", from)).toEqual(new Date(2026, 10, 21, 19, 30));
  });

  test("test_FR_FSRS_04_reminder_waits_for_the_first_day_cards_are_due", async () => {
    const nextDue = new Date(Date.now() + 3 * 24 * 3600 * 1000);
    const when = await scheduleReviewReminder({
      enabled: true,
      time: "07:30:00",
      dueCount: 0,
      nextDue: nextDue.toISOString(),
    });
    expect(when).not.toBeNull();
    expect(when!.getTime()).toBeGreaterThanOrEqual(nextDue.getTime());
    expect(when!.getHours()).toBe(7);
    expect(when!.getMinutes()).toBe(30);
    expect(scheduled).toHaveLength(1);
  });

  test("test_FR_FSRS_04_due_now_schedules_the_next_reminder_time", async () => {
    const when = await scheduleReviewReminder({
      enabled: true,
      time: "19:00:00",
      dueCount: 4,
      nextDue: null,
    });
    expect(when!.getTime()).toBeGreaterThan(Date.now() - 1000);
    expect(when!.getTime() - Date.now()).toBeLessThanOrEqual(24 * 3600 * 1000);
  });

  test.each([
    [{ enabled: false, time: "19:00:00", dueCount: 3, nextDue: null }],
    [{ enabled: true, time: null, dueCount: 3, nextDue: null }],
    [{ enabled: true, time: "19:00:00", dueCount: 0, nextDue: null }], // no cards at all
  ])("test_FR_FSRS_04_nothing_scheduled_when_not_applicable %#", async (options) => {
    expect(await scheduleReviewReminder(options)).toBeNull();
    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
    expect(scheduled).toHaveLength(0);
  });

  test("test_FR_FSRS_04_permission_denied_schedules_nothing", async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });
    const when = await scheduleReviewReminder({
      enabled: true,
      time: "19:00:00",
      dueCount: 2,
      nextDue: null,
    });
    expect(when).toBeNull();
    expect(scheduled).toHaveLength(0);
  });
});
