# Cost per user and AI privacy

## 1. Free tiers can't ship to real users

Google's free Gemini API tier may use what you send to improve its products. The paid tier is listed as not used for that, but check the "Used to improve our products" row for the exact model on the [pricing page](https://ai.google.dev/gemini-api/docs/pricing) before launch. That contradicts Dot's privacy promise, so before the first pilot users:

1. Turn on billing for the Google Cloud project that owns `GEMINI_API_KEY` (or create a key in a billed project), then
   `npx supabase secrets set GEMINI_API_KEY=... --remote=shplbytbkrfrxamzydqa`.
   No code change is needed: the same key name and endpoint are used.
2. Confirm the chosen model shows "Used to improve our products: No" on the paid tier.
3. Groq (the fallback) says in its terms that it doesn't train on API data; still list it in the privacy policy as a processor.
4. Update the privacy policy: name Google (Gemini) and Groq as processors; audio deleted after processing.

A paid key also removes the free-tier rate limits (the 429 "quota exceeded" errors), which is the real fix for "speakers missing when Gemini is over quota".

## 2. What one user costs: the model

The token counts below are Google's own: audio is **32 tokens per second** (1,920 per minute), whatever the bitrate. The prices are examples only and must be checked against the pricing page, because Flash prices change (some have intro prices until 31 Dec 2026).

Assumptions for a founder: **3 hours of kept speech a day** (after the phone drops silence and noise), cut into about 60 moments.

| Step | Per day | Tokens | Example price | Cost/day |
|---|---|---|---|---|
| Listen (audio in) | 180 min | 345,600 audio | $1.00 / 1M audio | $0.35 |
| Voice sample sent with each moment | 60 × 12 s | 23,000 audio | $1.00 / 1M | $0.02 |
| Listen (transcript out) | 180 min × ~200 | 36,000 out | $3.00 / 1M out | $0.11 |
| Extract (prompt + transcript in) | 60 moments | ~130,000 text | $0.50 / 1M | $0.07 |
| Extract (items out) | 60 moments | ~18,000 out | $3.00 / 1M | $0.05 |
| Embeddings, Ask, day summary | — | small | — | ~$0.02 |
| **Total** | | | | **≈ $0.60/day ≈ $18/month** |

A student with 1 hour a day is about a third of that (~$6/month).

### Ways to bring it down (in order of impact)

1. **The phone's speech detection** already throws away silence, fans and traffic before upload. The kept minutes are the whole bill, so measure them first.
2. **Batch processing at half price.** Moments don't need to be understood within seconds. The Gemini Batch API is about 50% cheaper. Process during the day in batches and keep live processing only for "Dot, forget that".
3. **A cheaper model for listening.** Flash-Lite, or Whisper on Groq for transcription ($0.111/hour for large-v3, $0.04/hour for turbo, see [Groq pricing](https://groq.com/pricing)) plus Gemini only for extraction: 3 h/day ≈ $0.12–0.33/day for transcription.
4. **Skip the voice sample** once the server knows the user's voice well (or send it only for moments with more than one voice).
5. **Price tiers**: a plan with a daily cap (e.g. 2 h of kept speech), and "Pro" for heavy users.

## 3. Measure the real number (after deploy)

Every Gemini call now logs one line:

```
usage {"step":"listen","model":"gemini-3.8-flash","audio":5760,"text":900,"out":610}
```

To sum a day, run this from `backend/`:

```
npx supabase logs --remote=shplbytbkrfrxamzydqa --search "usage" --since 24h --output-format json > usage.json
```

Then add up `audio`, `text` and `out`, and multiply by the current prices. Divide by active users to get the number for the deck. Until that's done, quote the model above as an **estimate**, not a measured figure.
