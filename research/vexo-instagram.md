# Vexo: Instagram research (2026-12-08)

## How this was gathered
**Sources**
- @tryvexoai (company)
- @realharismalik (CEO, ex-Tesla)
- @kiani_build (Farqaleet Kiani; on screen he says he "quit Tesla")
- @vikramnarra (ex-Amazon and Shopify per a reel; he posts no reels of his own)

**Method**
- **Downloaded:** all 91 reels from the four profiles' Reels tabs, back to about Oct 2026. Files are in `research/vexo-audio/` (MP4s, kept locally; consider gitignoring them).
- **Audio:** transcribed locally with Whisper (`small`) into `vexo-audio/tx/<id>.txt`, each with the caption, speech and view count.
- **Visuals:** a contact sheet per reel, one frame every 3 s, in `vexo-audio/frames/<id>/sheet.jpg`.
- **Screenshots:** the clearest hardware stills are in `research/vexo-img/`.

**Limits**
- **Read only:** no likes, follows, comments or messages.
- **Logged out:** Instagram served the logged-out view, so the story highlights (FAQ, Band, Ring, BTS) were not opened.
- **Photo posts:** only partly covered.
- **Transcript quality:** Whisper mangles some names (for example "Bexo" or "Vexel" for Vexo), and some transcripts are background music.
- **Repeats:** 12 of Kiani's reels are the same colour-wheel design ad, posted repeatedly to test the algorithm.

Reel IDs open at `instagram.com/reel/<id>/`.

## 1. Hardware
| Finding | Evidence |
|---|---|
| **Chip:** prototypes (v1/v2) use a **Seeed Studio XIAO** (ESP32-S3 class) with a small pouch LiPo soldered on. v2 has "still the same chip, still the same battery", and Claude Code is prompted to flash the board. | DfBCj-vs8RX (33.8K views), DfYl3gSyds8; still `vexo-img/v2-24.jpg` (XIAO plus battery on a USB-C cable) |
| **Power chip:** v2 adds a separate power-management chip. A commenter asked why, since the XIAO already has one. | DfBCj-vs8RX comments |
| **Production board:** custom green circuit boards (about 8 shown), supplier "locked and paid". Firmware was written before the boards arrived. | kiani post Dgqzoo5y4LL; reel DgIBSabgrHd; `vexo-img/kiani-production-parts.png` |
| **Assembly:** hand-soldered by the founders, about 20 units in 5 hours, at 3:35 am before a YC event. Some units wouldn't turn on, and some were demoed uncharged. | Df8g5-dsQpR |
| **Enclosure:** v1/v2 were resin SLA prints in matte black with a hinged two-part pod. Commenters said it looked like "a TV". Production uses anodised aluminium in black, champagne/rose-gold, gold and silver, with resin brackets inside. | DfBCj-vs8RX; `haris-v2-*.jpg`; `kiani-production-parts.png` |
| **Strap attachment (production render):** a curved metal bar, part of the module frame, sits across the top. A woven nylon loop strap passes under the module like a Whoop sensor. Colours are black, sage/olive, light grey and an "orange strap" variant. The influencer review shows a gold or champagne module on a sand or white knit strap. | DfsKIg9yU7E launch film; `vexo-img/launch-28.jpg`, `launch-31.jpg`, `review-21.jpg` |
| **Controls and lights:** a pill-shaped **side button** ("press this button on the side to stop listening"), a single **green status LED** next to it, and a pin-hole, likely the mic port, by the button. | DfsKIg9yU7E; `vexo-img/launch-34.jpg` |
| **No screen:** "Since the Vexo band doesn't have a display… everything can be found within the app." | DgNW9BovKE3 (paid influencer ad) |
| **Battery claim:** "even on this version, we're doing four days" (CEO), and "advertised to last up to four days on a single charge" (influencer). The **4-day claim is verified.** | DgDrJ3JM3Cw, DgNW9BovKE3 |
| **Weight:** "super lightweight" | DgNW9BovKE3 |
| **Not seen anywhere:** microphone count, heart-rate or temperature sensors, haptics, the magnetic charger, IP54, and exact dimensions. These web-search claims are **unverified on Instagram**. A ring form factor was dropped ("the ring is slowing us down"). | DgDrJ3JM3Cw |

## 2. How they handle the hard problems
- **Battery while always listening:** a 4-day claim. They stream audio to the phone over BLE, so the band itself is just a mic and radio. The phone app shows the band's battery percentage (for example 47%). (DfBCj-vs8RX app frames)
- **Offline and sync:** the band pairs with a phone app (device name "Vexo-YC-18"; app redesigned from dark mode to white). Memories sync to a **Mac app** (DgKQNp4PmNS). Nothing is said about storage on the band itself.
- **Speech-to-text:** live transcription appears in the app in real time ("Testing 1, 2, 3"). The provider isn't named in reels. Deepgram and ElevenLabs sponsored their hackathon.
- **Language:** a CEO reel shows it summarising a conversation that was **mostly in Urdu** with a high-school friend: "What language should we test next?" (Df_wNv7CcQN). **This is our language edge, and they are already pitching it.**
- **Speakers and people:** "Who did I talk to three days ago?" and "who are all the people I met at the event last week?" both work (DgKQNp4PmNS, DfsKIg9yU7E). A skit about calling the wrong "Jahanzeb" points to resolving contacts by context (DgGaOrMCkh3). The method isn't shown.
- **Privacy, mute and consent:**
  - Say "Hey Vexo, forget the last two hours", or press the side button to stop listening (DfsKIg9yU7E).
  - The app has "Delete this part" and "Phone paused / listening" states (DgNW9BovKE3 frames).
  - The ad claims "Vexo **never keeps your audio**. Only you can see your memories and you can delete them whenever you want" (DgNW9BovKE3).
  - **Nothing about bystander consent.**
- **Approval before acting:**
  - DoorDash: "once it's done all of that it's gonna ask me if I want to make the order… I click approve" (DgGT1c1ioIN).
  - Email resend: "He taps Confirm" (DgdBJs8MMCr).
  - Deck send: "sent the deck as soon as he tapped confirm" (DgermxGM-Sr).
  - **Confirmed:** the phone gets a confirm tap before outgoing actions.
- **Wake word:** "Hey Vexo" for commands, plus always-on passive capture for memory (DgD7-t4gojr).

## 3. Agent integrations and demos
| Demo | Reel |
|---|---|
| **Claude Code from the wrist with the laptop closed** ("Hey Vexo… fix the bug") | DgLrBOrBNZB |
| **Codex:** "go on my Codex terminal and tell it the demo is going great"; "control all your AI agents like Claude, Grok and Codex… even when your laptop is turned off" | DgRueoCJHon |
| Launch: "ask Claude to build a feature you just discussed at lunch", "ask ChatGPT to plan the trip"; "connect Vexo to all your favorite apps and tools" | DfsKIg9yU7E (52.9K views, the top reel) |
| "Vexo captures that in the background and makes it available to **Codex in real time**" | Df_G7nTEiA4 |
| **VEXO bots:** cloud or local agents using "over 2,000 different connectors". A morning brief from meetings and email, inbox triage with draft replies, **JIRA/GitHub ticket → starts a PR**, and workouts or sleep → a training plan. (2,000 connectors suggests Composio, Pipedream or MCP.) | DgbHcpMsZws |
| WhatsApp messages, reminders, weather, a pie chart, family dinner (group chat + calendar block + grocery reorder) | DgD7-t4gojr, DfsKIg9yU7E |
| DoorDash ordering with approval | DgGT1c1ioIN |
| Voice workout and food log | Dgc_r1LBUEN, Dge1BRNI8DS |
| Laptop wakes up, attaches a file and resends an email (a story-ad) | DgdBJs8MMCr |
| Memory recall: a birthday gift idea from a week-old conversation | DgGTarrmZuq |

Claude Code and Codex control **is already their headline**. Our "MCP for coding agents" is not unique.

## 4. Go-to-market
- **Funding:** YC F26 and Paul Graham ("you guys will be the next Apple", De1fkU_MJuq). "We just crossed 1 million" after nine investor meetings in one day, 13 days before Demo Day (DgDrJ3JM3Cw).
- **Sales:**
  - "52 sales in 1 day" (Df58iVuMZ42).
  - Eight orders at one point (DgDrJ3JM3Cw).
  - 20 orders fulfilled by hand (Df8g5-dsQpR).
  - A YC-alumni crowd demanding units: "give me the device right now" (Df-JUODHE13).
  - Shipping starts **Jan 30, 2027** (launch caption).
- **Price:** not spoken in reels. **50% off** for Black Friday and the holidays (DgNW9BovKE3, DgBDM7LEwlW). The $199 list price from web search is not contradicted.
- **Content engine:**
  - A daily "**N days until Demo Day**" vlog series across 3 accounts, all collab-posted.
  - Founder backstories: Pakistan small town, Tesla rejections, the wedding put on hold.
  - Skits.
  - AI-generated 3D story ads (DgermxGM-Sr).
  - A paid UGC influencer review (DgNW9BovKE3).
  - "Trial reels", at most 5 a day, and **reposting reels as ads**: "it only did well as an ad" (DgHDdFpGVGE).
  - They are training an AI editor to replace their video editor (DgFA4NIB2_B).
  - They spent **$95K on AI tokens** (Df9TcIxzzNz).
- **Hackathon:** VexoHacks at YC SF, Nov 14. Captions say 250 to 300 builders, $15K+ in prizes, and a YC final-round interview for the winner. Sponsors were OpenAI, Google DeepMind, ElevenLabs, Stripe, Brex, Mastra, MiniMax and Superserve. Hackathon reels pulled **33.9K views**.
- **Community:** a Friendsgiving for beta testers ("what is one thing you'd want us to build?"); 20 beta testers onboarded in a day; influencers recruited through LinkedIn.
- **Best performers:**
  - the 52.9K launch film
  - 33.9K hackathon
  - 33.8K "how to build v2" hardware vlog
  - 86K "I got rejected by YC" (pinned)

  **The hardware build vlog performs as well as a polished launch film.**
- **Comments ask:**
  - "Ok but what does this thing actually do?"
  - What the battery life is.
  - Whether it's open source.
  - Which resin printer they use.
  - How to charge the tiny batteries.
  - When production units ship ("Hurry up!").

## What Ezo should copy
1. **Build vlogs and a daily countdown series.** Their hardware vlog got 33.8K views on a ~2K-follower account. Post enclosure prints, XIAO bring-up and soldering.
2. **Our path matches theirs:** XIAO ESP32-S3 plus a small LiPo in a resin pod, then aluminium. Copy the **top-bar frame that the strap loops under**. Our current pods use under-lid strap loops that add about 5 mm.
3. **Side button, one status LED, and "forget the last X hours"** as privacy controls. Copy the confirm tap before any outgoing action.
4. **A hackathon as distribution.** Sponsors pay, builders become users. A smaller Rawalpindi or Islamabad version (NUST, FAST, LUMS) built on our MCP server.
5. **Repost the best reels as ads, use trial reels, and post 1–5 a day.**
6. **Publish battery life and answer "what does it do" in the first line.**

## What Ezo should do differently
- **Language:** they already demo Urdu recall, so we must go deeper. Do **Urdu, Roman Urdu and Punjabi code-switching** in transcripts and commands, and voice replies in Urdu. Show Pakistani office and bazaar use, not SF.
- **Price and local:** sell in PKR, pay with JazzCash or Easypaisa, and deliver locally. Vexo ships from SF from Jan 30 at $199 (half off at times).
- **Coding agents:** "MCP for coding agents" is **not** an edge. They demo Claude Code and Codex from the wrist and GitHub-to-PR bots. Our edge is to be **open (a standard MCP server any agent can use)** plus local-first.
- **Bystander consent:** they never address it, so we make it a feature. A visible recording light, a spoken or LED cue, and a "speakers who opted out" list.
- **Positioning:** Vexo targets everyone (students, gym, DoorDash). We target founders and leaders: meetings, follow-ups, team decisions.

## Screenshots (`research/vexo-img/`)
- `launch-34.jpg`: production render with the pill side button, green LED and strap bar.
- `launch-28.jpg`, `launch-31.jpg`: module frame and woven strap.
- `launch-25.jpg`, `launch-37.jpg`: strap colourways and module.
- `review-21.jpg`, `review-39.jpg`: influencer unit (gold/sand) and the app's delete/paused UI.
- `v2-24.jpg`, `v2-30.jpg`, `v2-39.jpg`, `v2-42.jpg`: XIAO plus LiPo, the app with the band paired, and the v2 pod in hand and on the wrist.
- `kiani-production-parts.png`: production circuit boards, LiPos, aluminium shells and resin carriers.
- `haris-v2-*.jpg`: resin v2 pods.
