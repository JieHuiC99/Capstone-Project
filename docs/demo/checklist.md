# Demo checklist

## Hosted demo (main route, ADR-023/024)

10 minutes before presenting:

1. Open `https://lotl-demo.onrender.com/api/health/?deep=1`. Expect `"status":"ok"` and
   `"model":"ok"`. A wait of about a minute means the service was asleep, so check the uptime
   monitor afterwards.
2. Open the Lotl APK on the phone, sign in with the demo account and send one chat message.
3. Keep a short screen recording of chat, voice and flashcards as a backup.
4. If the hosted demo fails, use the laptop setup below (`demo.ps1`) as the fallback.

## Laptop demo (RAM budget, ADR-018)

The laptop has 7.7 GB of RAM and no upgrade path (L-17). On 23 Nov 2026, quitting browsers and
background apps **doubled free RAM at idle (805 → 1,840 MB)**. A spoken turn also got faster
with no code change: speech recognition went from 6.9 to 3.8 s and the reply from 4.0 to 2.9 s.
The figures are in `eval/results/ram_profile.csv` and `docs/sprint-notes/week09.md`.

## 15 minutes before

1. **Plug the laptop in.** On battery, object detection is about 8 times slower (ADR-016).
2. **Quit these apps from the system tray as well, not only their windows:**
   - Chrome and Edge, including "continue running background apps";
   - Spotify, Teams, ChatGPT, Steam, Discord, OneDrive sync;
   - VS Code and the Claude app.

   Each can hold hundreds of MB, and the Claude app alone held about 2.9 GB.
3. **Quit Ollama from the tray.** `demo.ps1` then starts it with RAM-saving settings, for that
   process only:
   - one model at a time;
   - one request at a time;
   - flash attention;
   - an 8-bit KV cache.

   If the tray app is left running, everything still works, but these savings are not applied.
4. **Pick the profile for the demo:**

   | Demo | Command | Starts | Peak private memory |
   |---|---|---|---|
   | Chat, voice, flashcards, roleplay, certification, dashboard | `.\scripts\demo.ps1 -Profile core` | API, relay, Expo, Ollama, speech | about 2.6 GB |
   | Camera AR (Look & label, hunt, What's this?) | `.\scripts\demo.ps1 -Profile ar` | core + vision | about 4.5 GB while CLIP is loaded |
   | 3D world (Workstream D) | `.\scripts\demo.ps1 -Profile world` | core; the 3D runs on the phone | about 2.6 GB + Workstream D's measured cost |
   | Live room (Workstream B) | `.\scripts\demo.ps1 -Profile live` | core, plus the realtime service once built | to be measured |

5. **Read the pre-flight line.** It prints free RAM and the profile's expected peak, and lists
   heavy apps that are still running. It warns but never blocks.

## During the demo

- **First use after a pause is slower.** The first voice turn after 5 idle minutes reloads
  Whisper, which takes about 1 s plus a slower first decode. The first "What's this?" loads
  CLIP, which takes about 2 s.
- **Warm up just before the examiners watch.** Do one spoken turn and one What's this?.
- **For latency measurements (NFR-PERF-01, NFR-PERF-04),** set `$env:ASR_IDLE_MIN = "0"` and
  `$env:VISION_IDLE_MIN = "0"` before starting, so models stay loaded and cold loads do not mix
  into the results. Otherwise, report cold turns separately.
- **Use the static web export for any laptop browser use** (`npx expo export --platform web`,
  served from 127.0.0.1) rather than the Metro web dev server. Metro already holds about
  670 MB for the phone.

## Remote evaluators: public link (ADR-022, L-64)

- **Start the demo with a public link:** `.\scripts\demo.ps1 -Profile live -Tunnel` (or `-Tunnel` with no profile to
  include camera AR, which needs more RAM). The link is printed at the end and is already on the clipboard; send it to the evaluator with
  their demo account.
- **Keep the laptop plugged in, awake and online** for the whole session. Set Windows sleep to "Never" on mains
  power. The link stops when the demo stops and is new on every start.
- **What evaluators can use:** the web app and live rooms from any network. Voice (the browser records WAV)
  and camera AR (webcam) are built for the browser but not yet confirmed with a real microphone and
  webcam: try one of each yourself before a session. The browser asks for microphone and camera
  permission. Reminders are phone-only. Processing stays on this laptop. Cloudflare only relays the encrypted traffic.
- **Use a network that allows the tunnel.** Campus or other managed Wi-Fi may block its outbound port 7844
  (seen 1 Dec on a 172.18.x network; `demo.ps1` then warns). Put the laptop on your phone's hotspot or home
  Wi-Fi before the session, including for the viva.
- **Check before sending:** open `<link>/api/health/` on your phone with Wi-Fi off. It should say `ok`.

## After

- Close the demo windows. Ollama frees the model 30 minutes after the last turn. The speech and
  vision models free themselves after 5 idle minutes.
- To check RAM at any point: `.\scripts\ram-report.ps1 -Scenario <name> -Note "<what was open>"`.
