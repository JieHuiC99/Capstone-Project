# Traceability Matrix

Links each requirement in [requirements.md](requirements.md) to its module,
the tests that verify it, its status and the evidence. Automated test names
start with the requirement ID (e.g. `test_FR_AUTH_02_...`); manual test cases
are in [test-cases.md](test-cases.md).

**Status values:** Not started · In progress · Passed · Failed · Descoped

| Requirement | Module | Tests (automated / manual) | Status | Evidence |
|---|---|---|---|---|
| FR-AUTH-01 | Auth & profile | TC-AUTH-01..04 | Not started | |
| FR-AUTH-02 | Auth & profile | `test_FR_AUTH_02_*`; TC-PROF-02 | Not started | |
| FR-AUTH-03 | Auth & profile | TC-PROF-01 | Not started | |
| FR-AUTH-04 | Auth & profile | | Not started | |
| FR-CONT-01 | Content | `test_FR_CONT_01_*` | Not started | |
| FR-FSRS-01 | FSRS | `test_FR_FSRS_01_*` | Not started | |
| FR-FSRS-02 | FSRS | `test_FR_FSRS_02_*` | Not started | |
| FR-FSRS-03 | FSRS | `test_FR_FSRS_03_*` | Not started | |
| FR-FSRS-04 | FSRS | | Not started | |
| FR-FSRS-05 | FSRS | | Not started | |
| FR-CHAT-01 | Chatbot | | Not started | |
| FR-CHAT-02 | Chatbot | | Not started | |
| FR-CHAT-03 | Chatbot | | Not started | |
| FR-CHAT-04 | Chatbot | | Not started | |
| FR-VOICE-01 | Voice | | Not started | |
| FR-VOICE-02 | Voice | | Not started | |
| FR-VOICE-03 | Voice | | Not started | |
| FR-VOICE-04 | Voice | | Not started | |
| FR-RP-01 | Roleplay | | Not started | |
| FR-RP-02 | Roleplay | | Not started | |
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
| NFR-SEC-01 | Backend | `test_NFR_SEC_01_*`; TC-SEC-01, TC-SEC-02 | Not started | |
| NFR-SEC-02 | Cross-cutting | Secret scan; bundle inspection | Not started | |
| NFR-SEC-03 | Database | TC-SEC-03 | Not started | |
| NFR-PRIV-01 | Cross-cutting | | Not started | |
| NFR-USAB-01 | Whole app | UAT (SUS) | Not started | |
| NFR-COST-01 | Cross-cutting | Component/cost inventory in ADRs | Not started | |
| NFR-COMPAT-01 | Mobile | TC-M1-01 | Not started | |
| NFR-COMPAT-02 | Mobile | | Not started | |
| NFR-MAINT-01 | Backend | `test_NFR_MAINT_01_django_system_check_passes`, `test_NFR_MAINT_01_tests_use_isolated_database`; CI workflow | In progress | 2/2 smoke tests pass locally (14 Oct 2026); CI configured on every push |
