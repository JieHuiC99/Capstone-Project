# Cost and licence inventory (NFR-COST-01)

**Requirement:** every component is free and open-source, with zero recurring cost and no usage-capped
paid service. Where a free tier has quotas, the quota and the project's use of it are stated.

Checked 10 Nov 2026:
- Python licences from the installed package metadata (`capstone-core` venv);
- Node licences from `package.json`;
- Supabase limits from the Supabase documentation.

## Runtime components

| Component | Version | Role | Licence | Cost | Quota / cap that applies |
|---|---|---|---|---|---|
| Python (python.org, signed) | 3.12 | Backend runtime | PSF-2.0 | Free | — |
| Django | 5.2.18 LTS | API | BSD-3-Clause | Free | — |
| Django REST framework | 3.18.3 | API | BSD-3-Clause | Free | — |
| django-environ, django-cors-headers | 0.14.0, 4.9.0 | Settings, CORS | MIT | Free | — |
| PyJWT, ecdsa | 2.15.1, 0.19.2 | Token claims, ES256 signature | MIT | Free | — |
| fsrs (py-fsrs) | 6.3.2 | Scheduler | MIT | Free | — |
| transitions | 0.9.3 | Roleplay FSM | MIT | Free | — |
| janome (IPADIC) | 0.5.1 | Japanese tokeniser | Apache-2.0 (IPADIC: permissive NAIST licence) | Free | — |
| jieba | 0.42.1 | Chinese word segmentation (FR-LANG-03) | MIT | Free | — (pure Python; no native files, `sac_check` unchanged) |
| pypinyin | 0.55.0 | Pinyin readings and speech scoring (FR-LANG-03) | MIT | Free | — (pure Python) |
| requests (+ urllib3, idna, certifi, charset-normalizer) | 2.34.2 | HTTP to JWKS, Ollama, ASR service | Apache-2.0 / MIT / BSD / MPL-2.0 | Free | — |
| SQLite (standard library) | — | Local demo database | Public domain | Free | — |
| PostgreSQL driver psycopg (CI and Supabase only) | 3.x | Database | LGPL-3.0 | Free | — |
| Node.js | 24 LTS | Relay, ASR service, Expo tooling | MIT | Free | — |
| sherpa-onnx (WebAssembly) | 2.0.1 | Whisper inference (ADR-008) | Apache-2.0 | Free | — |
| @audio/aac-decode (FAAD2, WebAssembly) | 1.0.2 | AAC decoding | GPL-2.0 | Free | Copyleft: fine for this non-distributed prototype; a distributed build would need GPL-compatible terms or another decoder |
| Whisper base weights (OpenAI; sherpa-onnx int8 export) | — | Speech recognition | MIT | Free | — |
| onnxruntime-web (WebAssembly) | 1.31.1 | Object detection for camera AR (ADR-016) | MIT | Free | — (WebAssembly only; no native `.node` files, checked in CI) |
| jpeg-js | 0.4.4 | JPEG decoding in the vision service | BSD-3-Clause | Free | — (pure JavaScript) |
| YOLOX-Nano weights (Megvii, ONNX release 0.1.1rc0) | — | Camera-AR detector | Apache-2.0 | Free | Trained on COCO (annotations CC BY 4.0; images under Flickr terms), L-41 |
| SSD-MobileNetV1-12 weights (ONNX Model Zoo), spike only | — | Fallback detector candidate | Apache-2.0 | Free | — |
| OpenAI CLIP ViT-B/32 (Qdrant ONNX exports: vision + text) | — | What's this? (FR-AR-04, ADR-017) | MIT (weights and code) | Free | 607 MB in the user cache; text model used only to build concept embeddings; trained on undisclosed web data (L-41) |
| Ollama | — | Local LLM runtime | MIT | Free | — |
| Qwen2.5-1.5B-Instruct | — | Dialogue model | Apache-2.0 | Free | — (the 3B variant used only in the 6 Nov comparison has the Qwen Research licence) |
| `lotl-jlpt` (Qwen2.5-1.5B-Instruct + LoRA, GGUF Q4_K_M) | made by `training/jlpt_lora.ipynb` | Certificate-tuned dialogue model (FR-CHAT-08, ADR-019) | Apache-2.0 (base) | Free | — (same size as the base model; replaces it in Ollama, never loaded beside it) |
| Piper TTS (optional, off by default) | — | Server speech | Open source (MIT for the original release; check the version installed) | Free | Japanese voice dataset licence to verify before any use beyond the spike |
| Expo SDK / React Native | 58 / 0.88 | Mobile app | MIT | Free | — |
| expo-camera | 58.0.14 | Camera preview and snapshots for camera AR (FR-AR-01) | MIT | Free | — (included in Expo Go; approved by the developer, 23 Nov) |
| expo-document-picker | 58.0.5 | Pick an Anki/CSV file to import (FR-FSRS-12) | MIT | Free | — (approved by the developer, 13 Nov) |
| react-native-reanimated, react-native-svg, expo-linear-gradient | 4.7 / 15.16 / 58 | Animations, charts, mascot, gradients (ADR-009) | MIT | Free | — |
| Figtree font (`@expo-google-fonts/figtree`) | 0.4 | Interface typeface | SIL Open Font Licence 1.1 | Free | — |
| Expo Go (Play Store) | SDK 58 | Runs the app on test phones | Free app | Free | No EAS Build/Update services are used |
| supabase-js | 2.x | Sign-in on the phone | MIT | Free | — |
| Phone text-to-speech (expo-speech → Android/iOS TTS) | — | Spoken replies | Part of the OS | Free | Voice quality varies by device (L-25) |

## Hosted services (free tiers)

| Service | Use | Free-tier limit | Project's expected use | Risk |
|---|---|---|---|---|
| **Supabase Free** (Auth + Postgres) | Sign-in; optional hosted DB | 500 MB database per project (then read-only); 50,000 MAU; 5 GB egress; 2 free projects | < 20 accounts; DB tens of MB | **Paused after 7 days of low activity** (warning email first; restore within 90 days). Built-in email ≈2/hour to team addresses only (L-12). |
| GitHub (private repository) + Actions | Code, CI | Monthly Actions minutes on private repositories (GitHub Free plan) | 4 short jobs per push | CI can stop for the rest of the month if minutes run out. It is a development tool, not part of the product. |
| Hugging Face Hub | One-off model downloads | Free, no account needed | ~160 MB once (ASR model), checksummed | — |

No paid API, no card on file, and no usage-capped *product* dependency. A Supabase pause or the Actions
minute limit affects development only, not running costs.

## One-off training (not part of the running system)

Used **once** to make `lotl-jlpt` (FR-CHAT-08). The app never calls these services, and it runs on the base model without the result. The developer approved this reading of the "no usage-capped services" rule on 23 Nov 2026 (ADR-019).

| Item | Use | Licence / terms | Cost | Cap |
|---|---|---|---|---|
| Google Colab (free tier) **or** Kaggle Notebooks (free) | One T4 GPU session for generation (≈1–2 h) and one for training (≈0.5–1 h) | Provider terms; the developer's own account | Free | Usage-capped GPU time (Kaggle: weekly GPU hours; Colab: variable). A capped session only delays the one-off run, and the notebook resumes |
| Qwen2.5-14B-Instruct-AWQ (teacher) | Generates the synthetic dialogue | Apache-2.0 | Free | — (~10 GB download inside the GPU runtime, not on the laptop) |
| vLLM 0.33.0; Unsloth 2026.11.3 (+ TRL, PEFT, transformers); llama.cpp (GGUF export) | Generation; LoRA training; conversion | Apache-2.0; Apache-2.0; MIT | Free | — |

## Content

| Content | Source | Licence |
|---|---|---|
| N5 vocabulary (718 items) | elzup/jlpt-word-list via open-anki-jlpt-decks, from the tanos.co.uk list | Repo MIT; underlying list Creative Commons Attribution, **to verify** (`backend/learning/data/SOURCES.md`) |
| Practice sentences, grammar questions, roleplay scripts | Authored for this project | Repository licence |
| JLPT N4 and N3–N1 word lists (curriculum, ADR-019) | elzup/jlpt-word-list, from the tanos.co.uk lists | Repo MIT; underlying list CC BY (`backend/content/ja/curriculum/SOURCES.md`) |
| HSK 3.0 word lists, 2026 syllabus (words and pinyin only) | drkameleon/complete-hsk-vocabulary | MIT |
| CEFR A1–B2 word list | CEFR-J Wordlist 1.5 (Tono Laboratory, TUFS) via olp-en-cefrj | Free for research, education and commercial use with citation |
| JLPT grammar point levels (names and levels only) | Wikibooks *JLPT Guide* | CC BY-SA 4.0 (cited; no text copied) |
| Fine-tuning dialogue (`training/data/`) | Generated by Qwen2.5-14B-Instruct, filtered by the level checker (`training/DATA_CARD.md`) | Repository licence; teacher Apache-2.0 |

## Actions before UAT
- **Supabase:** open the dashboard or use the app at least every few days, so the project isn't paused
  during the 7–10 day UAT window.
- **Content:** verify the N5 list's Creative Commons attribution (FR-CONT-01).
