# Huawei ICT Competition 2026–2027 · Innovation track · Entry draft

**Project:** Ezo AI: an always-on AI memory that understands Pakistani conversations
**Topic:** Creating Innovative AI Applications Powered by Huawei Cloud
**Domain:** Consumer lifestyle · intelligent office/campus
**Team:** _3 students + 1 instructor, names and roles to fill in_

> Draft for Template 1. Sections follow the national-round checklist: background and value, innovation, data, key code, and measured results. Fill in the team details. Write only what is true when we submit. In particular, the Huawei Cloud section describes a plan until it is deployed.

---

## 1. Background, value and the problem

Founders, team leads and students spend their day talking. Meetings, calls, lectures and hallway chats are full of promises and plans ("send Ahmed the deck before Thursday", "call Bilal tomorrow at 10"). Most of it is never written down, so it gets forgotten.

Note-taking AI tools exist, but they fail people in Pakistan in three ways:

1. **Language.** People speak Urdu and English mixed in one sentence ("Friday tak enclosure ka test print chahiye"). Speech-to-text writes this in Hindi or Urdu script, mishears local names ("Pilal" for Bilal), and English-only tools lose the Urdu part entirely.
2. **Effort.** You have to press record, so the important moment is usually missed.
3. **Privacy.** An always-listening device is only acceptable if forgetting is as easy as speaking.

**Ezo** runs on your phone (and later on a small wristband). It listens in the background, keeps no audio, and turns conversations into a daily timeline of moments, tasks with real due dates, people, and ideas. You can ask it questions later ("what did I promise Ahmed?").

**Who it's for:** founders and team leads first (meetings and follow-ups), then students (lectures and group projects).

## 2. Application scenarios

| Scenario | What Ezo does |
|---|---|
| Team stand-up in Roman Urdu and English | Pulls out each task with an owner and a due date, e.g. "Friday tak" becomes Friday 11 Dec |
| Founder's call with a supplier | Records the people and promises, and reminds you when a task is due |
| Lecture with side whispering | Keeps the main lecture apart from side talk |
| Private moment | You say "Ezo, yeh bhool jao" (or "Ezo, forget that") and that recording is erased on the server |
| Looking something up later | Ask "what did we decide about the hackathon?" and get an answer from your own moments |

## 3. Innovation highlights

1. **Built for Pakistani speech.**
   - Hindi and Urdu-script output is rewritten into Roman Urdu, so transcripts stay readable and searchable.
   - A built-in list of Pakistani names, cities and universities, plus the people you mention most, guides spelling ("Pilal" becomes Bilal, "investment" becomes NUST).
2. **Spoken privacy commands with no AI round-trip.** "Ezo, forget that" or "Ezo, pichle 10 minute bhool jao" is matched on the server with tolerant rules. These cover wake-word mishearings (ezo, izo, ijo, eso), English and Roman Urdu verbs (forget, bhool jao, mita do) and number words (das, bees), and they skip negations ("mat", "don't"). The audio is never kept.
3. **Due dates that are actually right.** Language models often get weekdays wrong. Ezo gives the model a ready-made local calendar for the next 14 days in the phone's time zone. Then a check moves any task that names one weekday onto the correct date, and it also understands Roman Urdu day names such as jumma. Only true weekday names count: "hafta" is ignored because it also means "week".
4. **Offline-first capture.** Recordings are kept on the phone when there is no internet and uploaded in order later, with no duplicates.
5. **Agent-ready.** Your memory is available to AI agents through an MCP server (search moments, open tasks, people, ask memory).

## 4. Data selection and processing

- **Input:** short audio pieces (sessions are saved in 10-minute parts).
- **Steps:**
  1. Listening: speaker turns, setting and side threads, with a speech-to-text fallback.
  2. Script normalisation to Roman Urdu.
  3. Spoken-command check.
  4. Extraction of a summary and items (task, idea, person, topic, event) with due dates.
  5. Embeddings for search.
- **Privacy:** audio is deleted right after processing. Users can delete one moment, or "forget the last 15 min / 1 h / 2 h", which removes transcripts, items, audio and digests.
- **Test data:** natural English and Urdu/English conversations recorded with synthetic voices (several male and female speakers), played aloud and captured by a real phone microphone. This is end-to-end, not text-only.

## 5. Key code (to attach)

- `backend/supabase/functions/_shared/commands.ts`: spoken forget commands, in English and Roman Urdu
- `backend/supabase/functions/_shared/calendar.ts`: the local calendar for the prompt, and the weekday correction
- `backend/supabase/functions/_shared/vocab.ts`: Pakistani names and places, plus the people heard most
- `backend/supabase/functions/process-segment/index.ts`: the full pipeline
- `app/src/lib/outbox.ts`: the offline queue

## 6. Measured results (phone, real microphone, 8 Dec 2026)

| Check | Before | After |
|---|---|---|
| Due dates correct, English clip (Fri, before Thu, Sat, tomorrow) | 2 / 4 | 4 / 4 |
| Due dates correct, Urdu/English clip (Fri, before Thu, tomorrow) | 1 / 3 | 3 / 3 |
| Names correct in Urdu/English clip (Bilal, Ahmed, NUST) | 0 / 3 (Pilal, Ahmad, "investment") | 3 / 3 |
| Transcript in Roman Urdu, not Hindi script | ✗ | ✓ |
| Spoken forget command erases the recording (English, Urdu) | not available | 2 / 2 |

_Still being improved (be honest in the entry): non-name words in mixed speech ("pitch deck", "XIAO") and speaker separation when the listening model is over quota._

## 7. Huawei Cloud (required: at least one service)

_Plan, not done yet. Update this section once it is real._
- Host the visual demo page and API gateway on **Huawei Cloud ECS**.
- Option: move search or cache to **DCS (Redis)**, or the database to **RDS**.
- Option: try a **Huawei Cloud AI model service** for the extraction step and compare accuracy against the numbers above.

## 8. Open source

Already public on GitHub. Before the regional round, add an English deployment guide, a user guide, a licence, and demo screenshots or video.
