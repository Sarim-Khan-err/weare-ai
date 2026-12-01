# Weare AI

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
| **Capture** | Record a moment. Three modes in Settings: Session (tap on/off), Hold to talk, Always on (Android service, not built yet) |
| **Today** | The day as a timeline: summary of the day, each moment with tasks (tick off), ideas, people and who said what. ☰ browses previous days |
| **Ask** | Chat with your memory, by text or voice. Streamed, cited answers; chat history in the ☰ sidebar |
| **Settings** | Capture mode, account, sign out |

UX rule: every interaction works the way people already know from apps like Claude/ChatGPT. Keep it simple.

## Pipeline

mic → recording → Supabase Storage (private) → `process-segment`: Whisper (Groq) → transcript in English / Roman Urdu → Gemini (Groq fallback) extracts summary, tasks, ideas, people, topics, events → search vectors → audio deleted.

## Edge functions

| Function | Purpose |
|---|---|
| `process-segment` | Transcribe + understand one recording, then delete the audio |
| `ask` | Answer a question from your memories; streams NDJSON (`delta` / `done` / `error`) and saves the chat |
| `transcribe` | Spoken question → text (audio never stored) |
| `digest` | Journal-style summary of one day, saved in `digests` |
| `backfill-embeddings` | Fills in search vectors skipped while the AI provider was busy; the app calls it on start |

All functions act as the signed-in user (row-level security), except `process-segment`, which verifies ownership and uses the service role.

AI resilience (in `_shared/ai.ts`): Gemini gets one quick try; if it's busy, Groq is used and Gemini is skipped for 5 minutes. Model names can be overridden with secrets (`GEMINI_MODEL`, `EMBED_MODEL`, `WHISPER_MODEL`, `GROQ_LLM_MODEL`) without redeploying.

## Commands

From `app/`:

```bash
npx expo start --web      # run in the browser (mic needs a real browser, not an embedded pane)
npx expo run:android      # build and run on a phone/emulator
npm test                  # unit tests
npm run typecheck         # app + tests
npm run lint              # ESLint (React hooks rules)
```

From `backend/`:

```bash
npx supabase db push --remote=<project-ref>                        # apply new migrations
npx supabase functions deploy <name> --remote=<project-ref> --use-api
```

## Roadmap

- **Week 1:** ✅ app shell, capture modes, Google sign-in, uploads · ⏳ always-on Android service + on-device speech detection, power-button assistant trigger, Quick Settings tile (need a phone)
- **Week 2:** ✅ transcription, understanding, Today timeline, who-said-what
- **Week 3:** ✅ Ask (chat, voice, history, streaming), days history, day summary, tests · ⏳ "me vs others" voice recognition
- **Before other users:** landing page + privacy policy (to publish Google sign-in), paid / no-training AI tiers
- **Phase 2:** ✅ MCP server (read-only tools) · next: approved actions from agents, then the wearable band

## Setup (accounts you need)

1. Supabase project → `supabase db push` the migrations; enable Google auth and allow redirect URLs `weareai://**` and your dev URL.
2. Groq API key (transcription) and Google AI Studio key (Gemini) as Supabase edge function secrets `GROQ_API_KEY`, `GEMINI_API_KEY`, **never** in the app.
3. Copy `app/.env.example` to `app/.env` and fill in the Supabase URL + publishable key.

> Free AI tiers may use data for training. Fine for solo testing; switch to paid/no-training tiers before other users join.
