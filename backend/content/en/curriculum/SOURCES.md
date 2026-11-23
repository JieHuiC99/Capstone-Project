# English curriculum: sources and licences (FR-CHAT-06, ADR-019)

**Certificate: Cambridge A2 Key, CEFR A1–A2.** IELTS does not fit this pack. IELTS reports
bands that IELTS maps to the CEFR from about B1 upwards (official page: "IELTS and the
CEFR", ielts.org). It has no A1–A2 bands, so an A1–A2 learner cannot be aimed at an IELTS
score. A2 Key is already the exam in `exams.json`. Supporting IELTS would need a B1–B2 pack
(about 3,000 words), which is out of scope.

| File | What | Source | Licence |
|---|---|---|---|
| `A1.json`, `A2.json` | 1,164 A1 and 1,411 A2 headwords with part of speech | CEFR-J Wordlist Version 1.5 (source id `cefr-j-wordlist-1.5`), via `openlanguageprofiles/olp-en-cefrj`, `cefrj-vocabulary-profile-1.5.csv`, retrieved 2026-11-23 | CEFR-J terms: © Tono Laboratory, Tokyo University of Foreign Studies; free for research, education and commercial use with a proper citation; modified lists must cite it (cefr-j.org/download.html, read 2026-11-23) |
| `beyond.json` | 5,224 B1–B2 headwords, used to report the level of an out-of-level word | as above | as above |
| `rules.json` | Level order, allow-list, retry note, fallback lines | written for this project | same licence as the repository |

**Citation:** The CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, Tokyo University of
Foreign Studies. Retrieved from https://github.com/openlanguageprofiles/olp-en-cefrj on
23/11/2026.

## Notes
- English runs in **report mode**. Replies are checked and the result is stored, but they are
  not retried or replaced. Word forms are matched with simple rules (plural, past and -ing
  endings, and a short list of irregular forms), so a rare form can be misjudged.
- A capitalised word in the middle of a sentence is taken to be a name and is not judged.
