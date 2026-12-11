# What people hate about AI memory wearables, and where Dot can win

Researched 2026-12-11. Products: Limitless Pendant, Bee, Omi, Plaud NotePin, Friend, Rogbid Loop Memo, Vexo.
Dot's audience is international (founders and leaders first). Urdu support is not the edge.

**Caveat:** web search returned no Reddit threads directly. The evidence is reviews, Trustpilot, press and personal write-ups, some of which quote Reddit. Vexo has no public user feedback yet.

## The pains, most common first

| # | Pain | Evidence |
|---|---|---|
| 1 | **Noise and wrong speakers.** TV and music end up in summaries; voices are mislabeled; noisy rooms break transcripts. | Limitless reviews ([neralvo](https://neralvo.com/en-us/blogs/ai-voice-recorders/limitless-pendant-review), [anygen](https://www.anygen.io/showcase/limitless-artificial-intelligence-reviews/index.html)) |
| 2 | **Generic, unread output.** Summaries are "generic"; one reviewer stopped wearing it after a few days. Others say summaries are too short or too long. | [neralvo](https://neralvo.com/en-us/blogs/ai-voice-recorders/limitless-pendant-review), [Pocket review](https://www.maestrolabs.com/pocket-ai-review) |
| 3 | **Bystanders and home.** A partner banned the device at home; a CNN reporter felt uneasy recording strangers; two-party-consent laws; it listened in very private moments. | [Living on record](https://ekavc.substack.com/p/living-on-record-my-first-ten-days), [CNN](https://www.cnn.com/2025/11/16/tech/friend-ai-device-backlash-ceo-avi-schiffmann), [consent essay](https://pdmann.substack.com/p/always-listening-never-asking-what), [Futurism](https://futurism.com/ai-gadget-records-life.md) |
| 4 | **Flaky hardware and sync.** Constant Bluetooth re-pairing, sync failures, crashes, firmware updates that broke the device, units that stop charging. | [Trustpilot Limitless](https://ca.trustpilot.com/review/limitless.ai), [tldv on NotePin](https://tldv.io/blog/plaud-notepin-review/), [Trustpilot Plaud](https://dk.trustpilot.com/review/plaud.ai) |
| 5 | **The company disappears.** Limitless shut its app after Meta bought it, bricking pendants; Bee went to Amazon. Users lost their memory. | [Trustpilot Limitless](https://ca.trustpilot.com/review/limitless.ai), [mrktcorrect](https://mrktcorrect.com/blog/limitless-pendant), [Tom's Guide](https://www.tomsguide.com/ai/amazon-buys-wearable-ai-startup-bee-a-wrist-device-that-hears-and-transcribes-every-word-you-speak) |
| 6 | **A second to-do list.** Tasks live in the device's app, so people run two lists and the record has gaps. | [Living on record](https://ekavc.substack.com/p/living-on-record-my-first-ten-days) |
| 7 | **Start/stop friction vs battery anxiety.** Press-to-record misses things ("worst thing ever" on NotePin); always-on drains battery. | [tldv](https://tldv.io/blog/plaud-notepin-review/), [neralvo](https://neralvo.com/en-us/blogs/ai-voice-recorders/limitless-pendant-review) |

## More pains (second pass, 2026-12-11)
| # | Pain | Evidence |
|---|---|---|
| 8 | **Recording without being asked.** Meta glasses users on Reddit found the AI turning on and recording with no wake word. Dot's answer: a strict wake word (start of sentence, owner's voice) and the band's button. | [TechSpot](https://www.techspot.com/news/114214-meta-smart-glasses-secretly-recording-conversations-without-wake.html), [TechRadar](https://techradar.com/computing/virtual-reality-augmented-reality/some-ray-ban-meta-users-are-fuming-after-their-smart-glasses-make-secret-audio-recordings-but-meta-says-the-issue-is-resolved) |
| 9 | **"Remember this" saved as a reminder.** The assistant confirms it saved a memory, but it's filed wrong or not shown. Dot: everything is kept, and requests show exactly what will happen before approval. | [Meta community forum](https://communityforums.atmeta.com/discussions/ai-troubleshooting/possible-fixes/1368488) |
| 10 | **Lag, can't hear, disconnects.** Friend lagged 7–10 s and dropped out. | [Fortune](https://dc.fortune.com/2025/10/03/friend-ai-necklace-review-avi-schiffmann) |
| 11 | **Social burden.** Asking everyone around you for consent all day is tiring; people fear looking creepy. Dot: listening only while the button is on, with a visible light. | [NBC](https://www.nbcnews.com/tech/tech-news/wore-bunch-ai-devices-was-probably-overkill-rcna263705), [Cybernews](https://cybernews.com/tech/meta-smart-glasses-user-fears/), [Engadget](https://engadget.com/2212604/the-meta-glasses-backlash-is-changing-how-or-if-people-use-them) |
| 12 | **Paywalled features.** Meta put Conversation Focus behind a $20/month subscription; backlash on Reddit. | [BGR](https://www.bgr.com/2214673/meta-ray-ban-ai-features-subscrption-fee/) |

## Where Dot should win (picked for zero effort and portfolio impact)

1. **Loose ends, not summaries** (pains 2, 6). No wall of text. Each evening, only: promises *you* made, promises made *to you*, and decisions. "You told Sara you'd send the deck by Friday." Everything else stays searchable, not pushed.
2. **Agents close the loop, safely** (pains 2, 6). Vexo already does voice-commanded actions, so Dot's angle is *proposed* actions with a one-tap approve and the quote that triggered them. Dot drafts the follow-up email, the calendar invite or the ticket, and sends tasks into the tool you already use (Todoist, Notion, Linear, Apple/Google). One tap to approve. Already half-built through the MCP server.
3. **Privacy that works by itself** (pain 3). Auto-pause at home or in chosen places (recognised by Wi-Fi network, no setup screens), "don't record me" for anyone nearby, a visible listening light, no audio kept. The answer to "my partner banned it".
4. **Ignores what isn't a real conversation** (pain 1). TV, music, video calls on speaker and strangers are dropped; the owner's voice is known from one sample. Already partly built (media-scene filter, voice sample).
5. **Your memory can't be bricked** (pain 5). Open-source app and firmware, one-tap export, open MCP access. If Dot dies, your memory doesn't.
6. **Boring reliability** (pains 4, 7). The band pairs once like earbuds, buffers audio in its own memory when the phone is away, and the app shows when it last synced. No SD cards, no buttons to remember.

## Vexo right now (YC F26 Demo Day reel, `DgrQrR-sqzl`, 2026-12-11)
Transcript in `vexo-audio/DgrQrR-sqzl.txt`, frames in `vexo-img/demo/`.
- **Pitch:** "a personal assistant on your wrist": remembers everything you say and hear, and proactively does things for you.
- **Listens 24/7 for 4+ days** on one charge.
- **Voice commands with "Hey Vexo":** make a shopping list, order a present, do my emails, book a hotel, organize my finances, "send a follow-up email to all the founders I met today".
- **Controls your computer from the wrist:** demoed driving Codex and Claude Code, and live-editing a website by voice.
- **Form:** also worn as a gold aluminium clip on a lanyard, not only a wristband.
- **Traction:** first batch sold out after launch; YC F26.

**What this means for Dot:** "agents do things for you" is already Vexo's headline, so Dot can't win on that alone. The gaps they don't show:
- **No approval or trust story.** Ordering presents and sending emails from a voice command, with nothing shown about confirming first. Dot: every outside action is a one-tap approve, with the source quote shown.
- **Command-driven.** You still have to ask. Dot surfaces loose ends without being asked (idea 1).
- **Nothing for bystanders or home** (idea 3).
- **Closed.** Dot: open, exportable, can't be bricked (idea 5).

## Not worth chasing
- Health tracking (Rogbid, Whoop already own it).
- Companionship chat (Friend's backlash).
- Language support as the headline.

## Next
Build 1 and 3 first: they are the most visible in a demo and need no new hardware.
