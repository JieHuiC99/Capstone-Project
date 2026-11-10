# UAT session script and facilitator checklist (DRAFT)

About 45 minutes per participant. Record task outcomes in `eval/data/uat_tasks.csv` (copy
`uat_tasks.template.csv`), with the participant code only.

## Before the session (facilitator)

- [ ] Laptop on mains power; close browsers and heavy apps (memory is tight, L-17).
- [ ] Ollama running (`ollama list` shows `qwen2.5:1.5b`).
- [ ] Backend started at least **1 minute** before the session, so the voice models have warmed up
      (`scripts\demo.ps1`: API on localhost, Node relay on Wi-Fi; no firewall change); `/api/health/`
      returns ok on the phone's browser.
- [ ] `python manage.py voice_check` gives a sensible transcript.
- [ ] Phone: Expo Go open, same Wi-Fi (or hotspot), app loaded; note model, Android version and Expo
      Go version.
- [ ] Fresh test account prepared, **or** participant signs up during task T1 (email confirmation off).
- [ ] Consent form signed; participant code assigned; information sheet given.

## Introduction (2 min, read aloud)

> "Thank you for helping. I'm testing the app, not you; there are no wrong answers. Please think aloud
> as you go: tell me what you're looking for and anything confusing. I won't help unless you're stuck
> for a while. You can stop at any time."

## Tasks

Note for each task: completed (yes / with help / no), time (s), errors or hesitations, comments.

| # | Task given to the participant | Requirements | Test case | Success criterion |
|---|---|---|---|---|
| T1 | "Create an account and set your level to N5." | FR-AUTH-01, FR-AUTH-03 | TC-AUTH-01, TC-PROF-01 | Reaches Home with level N5 |
| T2 | "Review your flashcards until there are none left." | FR-FSRS-01, FR-FSRS-02 | TC-FSRS-01..03 | Rates at least 5 cards; finishes the session |
| T3 | "Have a short written conversation: tell the partner what you did last weekend (at least 3 messages)." | FR-CHAT-01, FR-CHAT-02 | TC-CHAT-01, TC-CHAT-02 | 3 replies received; participant notices the grammar feedback |
| T4 | "Save one word from the partner's reply to your flashcards." | FR-CHAT-03 | TC-CHAT-03 | Confirmation shown |
| T5 | "Now speak to the partner using the microphone (at least 3 turns)." | FR-VOICE-01, FR-VOICE-02, NFR-PERF-01 | TC-VOICE-03 | Spoken replies heard; facilitator notes any slow turn |
| T6 | "Complete the café roleplay." | FR-RP-01, FR-RP-02 | TC-RP-01 | Completion screen reached |
| T7 | "Practise reading 5 sentences aloud and look at your score." | FR-VOICE-01, FR-VOICE-03, FR-VOICE-04 | TC-VOICE-01, TC-VOICE-02 | 5 attempts with scores (these are also ASR-accuracy data, NFR-ACC-01) |
| T8 | "Take a mock test and look at your results." | FR-CERT-01, FR-CERT-02 | TC-CERT-01 | Score and breakdown shown |
| T9 | "Find out how your learning is going." | FR-DASH-01, FR-DASH-02 | TC-DASH-01 | Opens Progress and can explain one figure |
| T10 | "If a reply from the partner seemed wrong, report it." (Optional: give an example.) | FR-CHAT-04 | TC-CHAT-04 | Report confirmation |
| T11 | "Turn furigana off, then on again." | FR-UI-01 | TC-UI-01 | Readings toggle |

Not given as tasks (checked by the developer instead): password reset (TC-AUTH-03), offline review
(TC-FSRS-05), reminders (TC-FSRS-04), deleting data (TC-PRIV-01/02). These are tested by the developer
so participants' data isn't accidentally deleted mid-study.

## Questionnaire (10 min)

Hand over [questionnaire.md](questionnaire.md) (paper or a form without personal fields). Enter answers
into `eval/data/sus_responses.csv` under the participant code.

## Debrief (3 min)

- "What was most useful? What was most frustrating?" Note themes, not quotes that could identify the
  participant.
- Remind them of the optional 7–10 day review period (consent item 7) and how to withdraw.

## After the session (facilitator)

- [ ] `python manage.py purge_voice_audio` (reply audio is otherwise removed after 24 h anyway).
- [ ] Task notes saved under the participant code only; the consent form is filed separately, offline.
- [ ] Note any bugs found in `docs/limitations.md` or as issues; do not change the app mid-study
      unless a bug blocks tasks (record any such change and the date in the sprint note).

## After all sessions

```powershell
python eval/sus_summary.py
python eval/voice_latency.py --kind conversation --since <first UAT date>
python eval/voice_latency.py --kind practice --since <first UAT date>
python eval/fsrs_retention.py --since <first UAT date>
```

ASR accuracy by proficiency (NFR-ACC-01):
- Speaking-practice attempts already store each transcript and its kana CER (`voice_attempts`).
- Report them per participant group by exporting aggregates. No audio exists to re-run.
