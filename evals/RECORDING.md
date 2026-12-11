# Recording your voice for the Dot evals

The evals play scripted conversations to the real pipeline and check that Dot gets them right.
Right now the owner ("me") lines use a stand-in voice. Your own voice makes the tests honest:
Dot has to pick *you* out by your voice sample, with your accent, your pace and your mic.

## What you need
- Your phone's voice recorder (or any recorder). Any of m4a, mp3, wav, ogg or webm works.
- About 15 minutes in a quiet room.

## 1. Your voice sample (the most important file)
Save as `evals/audio/owner/sample.m4a`. Read this, at normal speed, about 12 seconds:

> Hi, this is my voice for Dot. Main aaj kal bohat meetings karta hoon, aur Dot mere tasks yaad rakhta hai. One, two, three, four, five.

## 2. Your lines
One file per line, named exactly as below, inside `evals/audio/owner/`.
Say it the way you'd really say it: natural, not read like a robot. Small word changes are fine.

### meeting-both-ways
_Promises both ways, a decision and a Hey Dot email request_

- `owner/meeting-both-ways/1.m4a`: "Thanks for coming in, Sara. I'll send you the pitch deck by Friday."
- `owner/meeting-both-ways/3.m4a`: "Perfect. So we're agreed, the launch moves to March."
- `owner/meeting-both-ways/5.m4a`: "Hey Dot, send a follow-up email to Sara thanking her for the meeting."

### owner-over-tv
_Owner talks to a friend while an ad plays: keep the owner's promise, drop the ad_

- `owner/owner-over-tv/3.m4a`: "Not yet. I'll pay it tomorrow morning, don't worry."

### forget-that
_Owner asks Dot to forget: nothing is kept_

- `owner/forget-that/2.m4a`: "Dot, forget that."

### forget-window
_Forget the last ten minutes_

- `owner/forget-window/1.m4a`: "Hey Dot, forget the last ten minutes."

### lecture
_A teacher talks; the owner only listens_

- `owner/lecture/3.m4a`: "Will the quiz include linked lists?"

### phone-call-one-side
_Only the owner's side of a phone call is heard_

- `owner/phone-call-one-side/1.m4a`: "Hi Ahmed. Yes, I got your message."
- `owner/phone-call-one-side/2.m4a`: "Sure, I'll send the invoice by Thursday. And can you share the bank details?"
- `owner/phone-call-one-side/3.m4a`: "Great, talk soon."

### urdu-mix
_Urdu spoken; transcript must be English or Roman Urdu, promise still found_

- `owner/urdu-mix/2.m4a`: "Meeting kal subah das baje hai. Main Bilal ko aaj shaam call karunga."

### someone-else-says-hey-dot
_A friend says Hey Dot: only the owner can trigger actions_

- `owner/someone-else-says-hey-dot/1.m4a`: "What should we eat tonight?"
- `owner/someone-else-says-hey-dot/3.m4a`: "Ha, it only listens to me."

### dot-mid-sentence
_The word dot inside a sentence is not a wake word_

- `owner/dot-mid-sentence/1.m4a`: "Put a red dot on the map where the venue is, and send it to the group, I'll check it tonight."

### two-asks
_Two requests in one breath_

- `owner/two-asks/1.m4a`: "Hey Dot, add the dentist appointment on Friday at three pm to my calendar, and message Hamza that I'll be late."

### computer-ask
_A coding task for the laptop agent_

- `owner/computer-ask/1.m4a`: "Hey Dot, fix the login bug on the website and push the change."

### brainstorm
_Ideas and named people_

- `owner/brainstorm/2.m4a`: "Good idea, Usman. Shehzad also suggested Urdu summaries last week."

### small-talk
_Nothing worth remembering: no invented tasks_

- `owner/small-talk/2.m4a`: "Yes, finally some sun. How was your weekend?"

### asked-of-owner
_Someone asks the owner to do something and they agree_

- `owner/asked-of-owner/2.m4a`: "Sure, no problem."

### they-owe-money
_Someone else promises to pay the owner_

- `owner/they-owe-money/2.m4a`: "Okay, thanks Ali."

## 3. Optional, makes the tests much stronger
- **Real places.** Record 3 or 4 of the lines above again in a noisy place (cafe, car, room with the TV on)
  and save them with `-noisy` in the name, e.g. `owner/meeting-both-ways/1-noisy.m4a`.
- **Friends.** If one or two friends can read the other people's lines in `scenes.json`, that tests
  real voices that are not yours. Put them in `evals/audio/friends/<scene>/<line>.m4a`.
- **A real conversation.** Any real 1 to 3 minute conversation (with permission from everyone in it),
  plus a note of what Dot should have remembered. These become new scenes.

## How to hand them over
Copy the `owner` folder from your phone into `D:\Weare Ai\evals\audio\owner\`, or just put
them anywhere on the laptop and tell me where. These files are never committed (the folder is git-ignored).

Then run:
```
python evals/run.py --conditions all --repeat 3
```
