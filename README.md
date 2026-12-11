# Dot AI

A personal AI memory. It listens through your day, remembers conversations, ideas, people and plans, lets you ask about them, and later hands context to coding agents over MCP.

## Repo layout

| Folder | What |
|---|---|
| `app/` | React Native + Expo (TypeScript) app. Android first, iOS later; also runs in the browser for development |
| `app/tests/` | Unit tests for pure logic (Node's built-in test runner) |
| `backend/supabase/migrations/` | Database schema, applied with `supabase db push` |
| `backend/supabase/functions/` | Edge functions (Deno); shared AI helpers in `_shared/ai.ts` |
| `mcp/` | MCP server: read-only access to your memories for Claude Code / Codex (see `mcp/README.md`) |

## The app

| Tab | What it does |
|---|---|
| **Capture** | Record a moment. Three modes in Settings: Session (tap on/off), Hold to talk, Always on (Android: listens in the background with a notification, keeps only speech, drops silence on the phone) |
| **Today** | The day as a timeline: summary, each moment with tasks, ideas, people and who said what. **Dot** card: "Hey Dot" requests to approve (email sent from your Gmail, meeting added to Google Calendar with invites and a Meet link, laptop work handed to Claude Code). Overdue / Upcoming with *Move to today*. **Dot learned**: facts about you to keep or remove. ☰ browses previous days |
| **Ask** | Chat with your memory, by text or voice. Streamed, cited answers that know your facts. Type a request ("email Sara the deck", "set a meeting with Ali Friday 3pm", "remind me to call mum at 6") and Dot drafts it right there |
| **Settings** | Capture mode, Google connection, what Dot knows about you, your voice sample, **Forget the last 15 min / 1 h / 2 h**, account |

Every morning at 8:00 a notification sums up the day ahead: what's due, what's overdue, what others owe you.

UX rule: every interaction works the way people already know from apps like Claude/ChatGPT. Keep it simple.

## Pipeline

On the phone every recording is first kept in an outbox folder in app storage, then uploaded; with no connection it waits and is sent on the next app start, recording or always-on chunk (`lib/outbox.ts`). Moments can be deleted from Today; deleting removes their memories, any stored audio and that day's saved summary.


mic → recording → Supabase Storage (private) → `process-segment`: Whisper (Groq) → transcript in English / Roman Urdu → Gemini (Groq fallback) extracts summary, tasks, ideas, people, topics, events → search vectors → audio deleted.

## Edge functions

| Function | Purpose |
|---|---|
| `process-segment` | Transcribe + understand one recording, then delete the audio |
| `ask` | Answer a question from your memories; streams NDJSON (`delta` / `done` / `error`) and saves the chat |
| `transcribe` | Spoken question → text (audio never stored) |
| `digest` | Journal-style summary of one day, saved in `digests` |
| `backfill-embeddings` | Fills in search vectors skipped while the AI provider was busy; the app calls it on start |
| `send-email` | Sends an approved email draft from the owner's Gmail (`gmail.send`) |
| `add-event` | Puts an approved meeting on the owner's Google Calendar, invites guests, adds a Meet link |
| `eval` | The test harness: runs a scripted scene through the real pipeline and returns what Dot understood, saving nothing (see `evals/`) |

All functions act as the signed-in user (row-level security), except `process-segment`, which verifies ownership and uses the service role.

AI on free tiers (in `_shared/ai.ts`): Gemini listens (speakers, your voice, TV, side conversations), rotating across several models and resting any that hit a limit. Text work (extraction, drafts, Ask) goes to Groq first, also rotating models, with Gemini as backup. Override with secrets (`GEMINI_MODELS`, `GROQ_LLM_MODELS`, `LLM_FIRST`, `EMBED_MODEL`, `WHISPER_MODEL`) without redeploying.

Laptop work: `cd mcp && npm run helper` runs approved "on my laptop" requests with Claude Code, in one folder, with file and web tools only (see `mcp/README.md`).

## Commands

From `app/`:

```bash
npx expo start --web      # run in the browser (mic needs a real browser, not an embedded pane)
npx expo run:android      # build and run on a phone/emulator
npm test                  # unit tests
npm run typecheck         # app + tests
npm run lint              # ESLint (React hooks rules)
```

### Android builds on Windows

- Windows long paths must be on (`LongPathsEnabled = 1`, set once as admin), and the build uses
  CMake 3.31 + Ninja 1.12 from `D:\Android\cmake-new` (`android/local.properties`:
  `cmake.dir=D:/Android/cmake-new`). The SDK's CMake 3.22 can't handle the long native paths.
- Gradle's cache lives on D: — set `GRADLE_USER_HOME=D:\gradle-home` before building.
- Standalone app (no computer needed): `android\gradlew.bat -p android app:assembleRelease -PreactNativeArchitectures=arm64-v8a`,
  then `adb install -r android/app/build/outputs/apk/release/app-release.apk`. It's signed with the debug
  key, fine for personal installs; a real release key is needed before the Play Store.
- `modules/weare-clock` is a tiny local native module: a tick that keeps reaching JS in the background
  (React Native pauses JS timers there), which always-on listening runs on.

From `backend/`:

```bash
npx supabase db push --remote=<project-ref>                        # apply new migrations
npx supabase functions deploy <name> --remote=<project-ref> --use-api
```

## Roadmap

- **Week 1:** ✅ app shell, capture modes, Google sign-in, uploads · ✅ always-on Android service + on-device speech detection · ⏳ power-button assistant trigger, Quick Settings tile
- **Week 2:** ✅ transcription, understanding, Today timeline, who-said-what
- **Week 3:** ✅ Ask (chat, voice, history, streaming), days history, day summary, tests · ⏳ "me vs others" voice recognition
- **Before other users:** landing page + privacy policy (to publish Google sign-in), paid / no-training AI tiers
- **Phase 2:** ✅ MCP server (read-only tools) · next: approved actions from agents, then the wearable band

## Setup (accounts you need)

1. Supabase project → `supabase db push` the migrations; enable Google auth and allow redirect URLs `weareai://**` and your dev URL.
2. Groq API key (transcription) and Google AI Studio key (Gemini) as Supabase edge function secrets `GROQ_API_KEY`, `GEMINI_API_KEY`, **never** in the app.
3. Copy `app/.env.example` to `app/.env` and fill in the Supabase URL + publishable key.

> Free AI tiers may use data for training. Fine for solo testing; switch to paid/no-training tiers before other users join.
