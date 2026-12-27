# Settle Sooner: discovery engine and Settle Check

Graduation project for a product management fellowship. Product: **Splitwise**. Goal: raise the share of shared expenses fully settled within 7 days of being added, without reminders to people who owe, without money incentives or gamification, and without changing how payments or UPI work.

| What | Link |
|---|---|
| AI discovery engine | https://splitwise-settle.vercel.app/engine |
| AI-native MVP: Settle Check | https://splitwise-settle.vercel.app |
| AI evidence log | https://splitwise-settle.vercel.app/evidence |

## What the discovery engine found

The engine read **6,647 public posts** (Splitwise and Splitkaro Play Store reviews, rival-app reviews that mention Splitwise, comments on 12 Indian YouTube videos about splitting and money owed, and 7 Indian articles and forum threads). 501 passed the settling filter, Gemini coded **457** as being about owing or settling, and **219** named a reason a balance stays open.

| Reason a balance stays open | Posts | Share | Product can fix under the rules |
|---|---|---|---|
| Doubt about the balance shown | 45 | 20.5% | High |
| Forgotten or low priority | 38 | 17.4% | Low (the fix people ask for is reminders) |
| Free-plan limits stop logging | 29 | 13.2% | Low (pricing) |
| In-app payment slow or failed | 24 | 11.0% | Low (payments are out of scope) |
| Awkward to ask for money | 22 | 10.0% | Medium |
| Balances across groups or currencies | 18 | 8.2% | Medium |
| Paid outside the app, never marked settled | 17 | 7.8% | High |
| Can only settle the full balance, not part or one item | 9 | 4.1% | High |

**Chosen opportunity:** the balance is not "settle-ready". People doubt the single netted number they see, or the money already moved on UPI or in cash in a way the app cannot record. Together that is 71 of 219 posts (32.4%), the largest area the product can fix within the rules.

Trips mostly settle fast (47 posts settle fast, 8 stay open) because the group settles together at the end. Open balances sit in ongoing relationships (friends, family, couples, flatmates) where balances keep rolling.

## How the engine works

1. **Collect** public posts from Google Play (Splitwise, Splitkaro, rivals), YouTube comments and linked articles. No logins.
2. **Clean**: mask names, handles, phones, emails and UPI IDs, drop duplicates, keep posts about owing or settling.
3. **Code** with Gemini, 20 posts per call, on a fixed codebook (group type, stage, speed, blocker, channel, role, trust, unmet need, exact quote) with a JSON schema. Code checks every value and deletes any quote that is not word for word in the post.
4. **Compare**: each blocker gets a share, a "stays open" rate and a fit score for the brief's rules.
5. **Check**: a 20-post golden set labelled by hand. Agreement: about settling 95%, settles fast or stays open 80%, channel 75%, group type 65%, main blocker 60% (70% with the three settle-ready reasons merged).

The engine page has a **Run it live** box: pull fresh posts from any source, or paste your own, and code 20 with Gemini.

## How Settle Check works

Paste your group's expenses (Splitwise list, CSV export, WhatsApp notes, Hinglish) and any UPI or cash payments you already made.

- **Gemini reads** the text into structured expenses and payments (JSON schema). Every item must trace back to a line in what you pasted, or it is dropped and reported. "Ashu" and "Asha" become one person, "2.4k" becomes 2400, "maine" means you.
- **Code does all the maths**: pairwise balances, a line-by-line breakdown of each balance, duplicate and split checks, and matching of your outside payments to open balances (full, partial, or paid one expense instead of the net).
- **You get** one card per person: what is still open, which payments only need recording, the exact steps to record them in Splitwise, and the expense each payment was for.
- A Splitwise CSV export works with no AI at all.

It never moves money, never stores what you paste, never asks for UPI or bank details, and never contacts anyone.

## Run it yourself

Node 18 or newer, no dependencies.

```bash
npm test          # 51 checks, no network or key needed
npm run dev       # http://localhost:3000 (add GEMINI_API_KEY to a .env file for the AI parts)
```

On Vercel, set `GEMINI_API_KEY` (free key from Google AI Studio). Without it, the engine falls back to keyword coding and Settle Check accepts CSV exports only.

## Files

| Path | What it is |
|---|---|
| `lib/sources/` | Public Play Store and YouTube readers |
| `lib/corpus.js` | Sources, privacy masking, pre-filter |
| `lib/codebook.js`, `lib/coder.js` | Codebook, prompt, schema, checks, Gemini batch coder |
| `lib/rules.js` | Keyword coder (fallback and baseline) |
| `lib/analyze.js` | Opportunity scoring, bias panel, golden-set agreement |
| `lib/settle.js`, `lib/ledger.js` | Settle Check: model extraction and grounding, all arithmetic |
| `data/snapshot.json` | The full run: volume, findings, golden set, corrections |
| `data/golden.json` | The 20 hand labels |
| `data/articles.json` | Linked article summaries |

Not affiliated with Splitwise. Public posts only.
