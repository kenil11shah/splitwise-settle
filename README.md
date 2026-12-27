# Settle Sooner: AI Discovery Engine and Settle Check

This is my graduation project for a product management fellowship. The product is **Splitwise**. My goal was to increase the percentage of shared expenses that are fully settled within 7 days of being added. The project rules did not allow reminders to people who owe money, rewards or games, or any change to how payments or UPI work.

| What it is | Link |
|---|---|
| AI Discovery Engine | https://splitwise-settle.vercel.app/engine |
| Settle Check, the AI prototype | https://splitwise-settle.vercel.app |
| AI Evidence Log | https://splitwise-settle.vercel.app/evidence |

## What the AI Discovery Engine found

The engine read **6,647 public posts**. These were Play Store reviews of Splitwise and Splitkaro, reviews of other split apps that mention Splitwise, comments on 12 Indian YouTube videos about splitting costs and money owed, and 7 Indian articles and forum threads. 501 of the posts mentioned owing or settling money. The AI model (Gemini) confirmed that **457** were really about it, and **219** gave a clear reason why a balance stayed unpaid.

| Why the balance stays unpaid | Posts | Share | Can the app fix it within the rules? |
|---|---|---|---|
| People do not trust the balance the app shows | 45 | 20.5% | Yes, a lot |
| People forget, or settling is not a priority | 38 | 17.4% | Very little, because the only fix people ask for is a reminder |
| The free plan limits how many expenses can be added | 29 | 13.2% | Very little, because this is a pricing decision |
| Payments inside the app are slow or fail | 24 | 11.0% | Very little, because payments cannot be changed |
| People feel awkward asking for their money | 22 | 10.0% | Partly |
| Balances are spread across groups or currencies | 18 | 8.2% | Partly |
| People paid outside the app but never recorded it | 17 | 7.8% | Yes, a lot |
| People paid part of the amount or one item, and the app cannot record it | 9 | 4.1% | Yes, a lot |

**The problem I chose:** the balance is not ready to be settled. People do not trust the number the app shows, or they already paid on UPI or in cash in a way the app cannot record. Together that is 71 of the 219 posts (32.4%). It is the biggest problem the app can fix within the rules.

Trip groups usually settle quickly (47 posts said they settled fast and only 8 said money stayed unpaid), because the group settles together at the end of the trip. The money that stays unpaid is mostly between friends, family, couples and flatmates who share costs all the time.

## How the engine works

1. **Collect.** It gathers public posts from the Google Play Store, YouTube comments and a few articles. It never logs in anywhere.
2. **Clean.** It hides names, usernames, phone numbers, emails and UPI IDs. It removes copies, and keeps only posts about owing or settling money.
3. **Label.** Gemini reads 20 posts at a time and fills in the same set of labels for each post, such as the type of group, the reason money stayed unpaid, how people paid, and an exact quote. The AI must choose from fixed answer lists, and the code checks every answer. Any quote that is not copied word for word is deleted.
4. **Rank.** Each reason gets a score based on how common it is, how often the money stays unpaid, and how much the app can fix it within the rules.
5. **Check.** I labelled 20 posts by hand and compared them with the AI. We agreed 95% of the time on whether a post was about settling money, 80% on whether it settled fast, 75% on how people paid, 65% on the type of group, and 60% on the exact reason. After merging three similar reasons, we agreed 70% of the time on the reason.

The engine page has a "Try it yourself" box. You can collect fresh posts from any source, or paste your own, and the AI will label up to 20 of them.

## How Settle Check works

You paste your group's expenses (a Splitwise list, a Splitwise export file, WhatsApp notes or Hinglish text) and any UPI or cash payments you already made.

- **The AI reads the text.** Gemini turns the text into a list of expenses and payments in a fixed format. Every item must point back to a line in what you pasted, or it is removed and reported. It understands that "Ashu" and "Asha" are the same person, that "2.4k" means 2,400, and that "maine" means you.
- **Normal code does all the maths.** It works out who owes whom, shows how each balance was calculated expense by expense, checks for duplicates, and matches your outside payments to your balances. It can tell if a payment covers the full amount, part of it, or one whole expense instead of the total.
- **You get one card per person.** Each card says how much is still unpaid, which payments only need to be recorded, the exact steps to record them in Splitwise, and which expense each payment was for.
- A Splitwise export file works without any AI at all.

Settle Check never moves money, never saves what you paste, never asks for UPI or bank details, and never contacts anyone.

## Run it yourself

You need Node 18 or newer. There are no other dependencies.

```bash
npm test          # runs 51 checks, with no network or key needed
npm run dev       # opens http://localhost:3000 (add GEMINI_API_KEY to a .env file for the AI parts)
```

On Vercel, set `GEMINI_API_KEY` to a free key from Google AI Studio. Without the key, the engine uses simple keyword rules instead of the AI, and Settle Check only accepts Splitwise export files.

## Files

| Path | What it contains |
|---|---|
| `lib/sources/` | Code that reads public Play Store reviews and YouTube comments |
| `lib/corpus.js` | The list of sources, the code that hides personal details, and the first filter |
| `lib/codebook.js`, `lib/coder.js` | The labels, the AI instructions, the answer format, the checks, and the code that sends posts to Gemini |
| `lib/rules.js` | The keyword rules used as a backup when the AI is not available |
| `lib/analyze.js` | The scoring, the bias checks, and the comparison with my hand labels |
| `lib/settle.js`, `lib/ledger.js` | Settle Check: reading the text with the AI, checking it against the input, and all the maths |
| `data/snapshot.json` | The results of the full run, including volumes, findings, hand-label checks and corrections |
| `data/golden.json` | My 20 hand labels |
| `data/articles.json` | Summaries of the linked articles |

This project is not connected to Splitwise. It uses public posts only.
