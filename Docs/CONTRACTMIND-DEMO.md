# ContractMind: 180-second demo and evidence

For the team presenting Neve under **Justicesphere AI: ContractMind**.

**The pitch in one line:** Neve finds the unfair clause, checks the fix against the law, and gets both sides to approve it.

## Before you present

1. Import the legal corpus and approve it with a second admin (README, "Preparing a demo").
2. Run `npm run seed-demo -- --renter ... --landlord ... --confirm --reset` from `web/`. This replaces earlier `[DEMO]` records for those two accounts.
3. Sign in as the renter in one browser and the landlord in another.
4. Record a full run as a fallback. Rehearse to 165 seconds.

## Script

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | The `[DEMO]` agreement | "Renters sign contracts they can't check. This one lets the landlord evict at any time and asks for a salami." |
| 0:20–0:55 | **Risk check** → open the eviction finding | "Neve quotes the exact clause and cites section 18 of the Premises Rent Control Act. These legal findings come from fixed rules, not AI, so the same contract always gets the same answer." |
| 0:55–1:30 | **Clauses** → "Vacating the flat" → **Show 1 proposed wording** | "Here is a fairer clause as a redline. Before anyone agrees, the rules check the new wording: eviction at will goes from *may conflict* to *passes*. AI can draft wording, but it never marks its own work." |
| 1:30–2:05 | As the landlord: **I agree with this wording** → **Apply to the clause** → **Show version history** | "Nothing changes until both sides agree. The old wording and both approvals are kept." |
| 2:05–2:25 | **Download amendment to sign** | "They leave with an amendment ready for a lawyer to review and both to sign." |
| 2:25–3:00 | One slide: test results, limits, business case | State your real numbers and limits (below), then who pays and how much. |

**Backup if sign-in fails:** the home page's **Try a clause** section shows clause, issue, cited law and redline with no account. Judges can use it themselves. If the network fails, use your recording.

## Evidence for each criterion

| Criterion | You can show today | Still missing |
|---|---|---|
| Impact | The whole workflow on a realistic contract | Time to review a contract by hand and with Neve, from real users |
| Creativity | AI wording checked by separate fixed rules, then approved by both parties | A side-by-side comparison with a general chatbot on the same contracts |
| Validity and commercial viability | Repeatable tests (below) | Lawyer-labelled contracts, customer interviews, a pilot, a price |
| Relevance and technical excellence | Cited law approved by two admins, version history, both-party sign-off, personal details masked before AI | A lawyer's review of the six rules |
| Presentation | The script above | Rehearsal, and a recording with timestamps |

## Test results you can quote

From `npm run eval` on 25 December 2026:

| Test | Cases | Precision | Recall | F1 |
|---|---|---|---|---|
| Legal rules | 17 | 100% | 91.7% | 95.7% |
| Contract risk rules | 9 | 100% | 100% | 100% |
| Conflicts between records | 25 | 88.9% | 100% | 94.1% |

Always say this with them: the sets are small and synthetic, and the team labelled them. They show the rules work as intended, not how accurate Neve is on real contracts. The known miss is rent "payable quarterly in advance", which the rules don't recognise as three months' advance.

## What to collect, in this order

1. **Lawyer labels.** Ask a tenancy lawyer to mark the problems in 20 to 30 anonymised contracts without seeing Neve's results. Report precision, recall and the misses.
2. **Time saved.** Have 5 to 10 people review the same contract by hand and with Neve. Record minutes and problems found.
3. **Buyers.** Interview at least 5 property managers or landlords with several flats. Ask what a contract review costs them now and what they would pay.
4. **Price.** Work out the AI cost per contract from **Admin → AI usage**, then set a price against it.

Never present an estimate as a measurement. Judges are told to look for evidence, and stated limits score better than claims they can't check.

## Limits to state

- Six rules, for Bangladesh residential tenancies, in English only.
- Applying wording updates Neve's record. The contract itself changes only when the parties sign.
- A passed check means these rules found nothing. It isn't legal advice.
