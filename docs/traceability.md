# Traceability Matrix

Links each requirement in [requirements.md](requirements.md) to its module,
the tests that verify it, its status and the evidence. Automated test names
start with the requirement ID (e.g. `test_FR_AUTH_02_...`); manual test cases
are in [test-cases.md](test-cases.md).

**Status values:** Not started · In progress · Passed · Failed · Descoped

| Requirement | Module | Tests (automated / manual) | Status | Evidence |
|---|---|---|---|---|
| FR-AUTH-01 | Auth & profile | TC-AUTH-01..04 | Not started | |
| FR-AUTH-02 | Auth & profile | `test_FR_AUTH_02_*` (7); TC-PROF-02 | In progress | Automated tests pass locally (15 Oct); device test pending |
| FR-AUTH-03 | Auth & profile | TC-PROF-01 | Not started | |
| FR-AUTH-04 | Auth & profile | | Not started | |
| FR-CONT-01 | Content | `test_FR_CONT_01_seed_loads_n5_items_with_provenance` | In progress | 718 N5 items seeded with source and licence (30 Oct); licence verification of the original list pending |
| FR-FSRS-01 | FSRS | `test_FR_FSRS_01_*` (4); TC-FSRS-01, TC-FSRS-03 | In progress | Automated tests pass locally (30 Oct); device test pending |
| FR-FSRS-02 | FSRS | `test_FR_FSRS_02_*` (6); TC-FSRS-02 | In progress | Stored state equals py-fsrs 6.3.2 output (30 Oct); device test pending |
| FR-FSRS-03 | FSRS | `test_FR_FSRS_03_higher_desired_retention_gives_shorter_interval`; TC-PROF-02 | In progress | Automated test passes locally (30 Oct) |
| FR-FSRS-04 | FSRS | | Not started | |
| FR-FSRS-05 | FSRS | | Not started | |
| FR-CHAT-01 | Chatbot | `test_FR_CHAT_01_*` (8), language-filter tests `test_L14_*` (9); TC-CHAT-01, TC-CHAT-05 | In progress | Automated tests pass (6 Nov); live HTTP run with Qwen2.5-1.5B: warm turns 1.0–1.3 s total; device test pending |
| FR-CHAT-02 | Chatbot | `test_FR_CHAT_02_*` (42); `eval/grammar_eval.py`; TC-CHAT-02 | In progress | Dev set: rules 8/10 exact fixes, 0/10 false alarms; LLM-only 1/10 (1.5B), 2/10 (3B) (`eval/results/grammar_detection_*.csv`, 6 Nov). Held-out set pending (developer); target not yet fixed |
| FR-CHAT-03 | Chatbot | `test_FR_CHAT_03_*` (10); TC-CHAT-03 | In progress | Automated tests pass (6 Nov); live run added 本 from a reply (matched the N5 bank); device test pending |
| FR-CHAT-04 | Chatbot | `test_FR_CHAT_04_*` (4); TC-CHAT-04 | In progress | Reports stored and listed in Django admin with the reported text (6 Nov); device test pending |
| FR-VOICE-01 | Voice | | Not started | |
| FR-VOICE-02 | Voice | | Not started | |
| FR-VOICE-03 | Voice | | Not started | |
| FR-VOICE-04 | Voice | | Not started | |
| FR-RP-01 | Roleplay | `test_FR_RP_01_*` (46, incl. one test per authored transition); TC-RP-01, TC-RP-02 | In progress | 2 branching N5 scenarios; every transition tested; live café run completed (6 Nov); device test pending |
| FR-RP-02 | Roleplay | `test_FR_RP_02_completion_adds_vocabulary_once`; TC-RP-01 | In progress | Live run added 7 café words once (6 Nov) |
| FR-CERT-01 | Certification | | Not started | |
| FR-CERT-02 | Certification | | Not started | |
| FR-DASH-01 | Dashboard | | Not started | |
| FR-DASH-02 | Dashboard | | Not started | |
| FR-PRIV-01 | Auth & profile | | Not started | |
| FR-UI-01 | Cross-cutting | | Not started | |
| NFR-PERF-01 | Voice | `eval/` latency script | Not started | |
| NFR-PERF-02 | Voice | `eval/` latency script | Not started | |
| NFR-PERF-03 | Backend | | Not started | |
| NFR-ACC-01 | Voice | `eval/` CER script | Not started | |
| NFR-ACC-02 | Voice | UAT questionnaire | Not started | |
| NFR-EVAL-01 | FSRS | `eval/` retention script | Not started | |
| NFR-SEC-01 | Backend | `test_NFR_SEC_01_*` (19); TC-SEC-01, TC-SEC-02 | In progress | Automated tests pass locally, including cross-user rating, conversation, roleplay and report attempts (6 Nov); manual cases pending |
| NFR-SEC-02 | Cross-cutting | Secret scan; bundle inspection | Not started | |
| NFR-SEC-03 | Database | `test_NFR_SEC_03_*` (CI, PostgreSQL); `check_rls`; TC-SEC-03 | In progress | Hardening implemented; Supabase verification pending |
| NFR-PRIV-01 | Cross-cutting | | Not started | |
| NFR-USAB-01 | Whole app | UAT (SUS) | Not started | |
| NFR-COST-01 | Cross-cutting | Component/cost inventory in ADRs | Not started | |
| NFR-COMPAT-01 | Mobile | TC-M1-01 | Not started | |
| NFR-COMPAT-02 | Mobile | | Not started | |
| NFR-MAINT-01 | Backend | `test_NFR_MAINT_01_django_system_check_passes`, `test_NFR_MAINT_01_tests_use_isolated_database`; CI workflow | In progress | 2/2 smoke tests pass locally (14 Oct 2026); CI configured on every push |
