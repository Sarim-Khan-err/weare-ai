# Weare AI

A personal AI memory. It listens through your day, remembers conversations, ideas, people and plans, and later hands context to coding agents over MCP.

## Repo layout

| Folder | What |
|---|---|
| `app/` | React Native + Expo (TypeScript) Android app, iOS later |
| `backend/` | Supabase: Postgres + pgvector, auth, storage, edge functions |
| `mcp/` | (Phase 2) MCP server exposing memories to Claude Code / Codex |

## Capture modes (user toggles in Settings)

| Mode | How it triggers | Battery |
|---|---|---|
| **Always on** | Foreground service + on-device VAD; only speech is uploaded | Highest |
| **Push to talk** | Hold the in-app button, a Quick Settings tile, or set Weare AI as the Android default assistant (long-press power/home), like Siri / Google Assistant | Lowest |
| **Manual** | On/off switch in the app for a session (meeting, lecture) | Medium |

## Pipeline

mic → VAD (on phone) → speech chunk → Supabase Storage → Whisper (Groq) → transcript → Gemini extracts tasks / ideas / people / topics / events → embeddings → audio deleted → timeline, search, chat, nightly digest.

## Roadmap

- **Week 1:** app shell, Google sign-in, capture modes, foreground recording + VAD, chunk upload
- **Week 2:** transcription + extraction edge functions, daily timeline
- **Week 3:** search, chat with memory, digest, voice enrolment (me vs others), UI polish
- **Phase 2:** MCP server, then the wearable band

## Setup (accounts you need)

1. Supabase project → run `backend/supabase/migrations/0001_init.sql` in the SQL editor; enable Google auth.
2. Groq API key (transcription), Google AI Studio key (Gemini). These go in Supabase edge function secrets, **never** in the app.
3. Copy `app/.env.example` to `app/.env` and fill in the Supabase URL + publishable key.

> Free AI tiers may use data for training. Fine for solo testing; switch to paid/no-training tiers before other users join.
