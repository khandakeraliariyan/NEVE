# ContractMind: 180-second demo and evidence

For the team presenting Neve under **Justicesphere AI: ContractMind**.

**The pitch in one line:** Neve finds the unfair clause, checks the fix against the law, and gets both sides to approve it.

## Before you present

1. Import the legal corpus, then have a second admin compare it with the official text and approve it (README, "Preparing a demo"). If that isn't done, see [If the laws aren't approved yet](#if-the-laws-arent-approved-yet).
2. Run `npm run seed-demo -- --renter ... --landlord ... --confirm --reset` from `web/`. This creates the **Dhanmondi flat rental agreement**, or puts it back to the start if those two accounts already have it. It is a sample contract, and its listing says so: tell the judges if they ask.
3. As the renter, open the agreement → **Issues** → **Run risk check**. Do this before you present: with the AI review, it took 34 seconds on 26 December. Run it again after a reset, which clears the results, and after the laws are approved, which links the findings to their text.
4. Sign in as the renter in one browser and the landlord in another.
5. Record a full run as a fallback. Rehearse to 165 seconds.

### If the laws aren't approved yet

On 26 December 2026, all six laws are loaded on the live site and none is approved, because that takes a second admin. The demo still works: the contract gets the same six legal results, and the eviction finding still cites section 18. What changes:

- **Proposed revisions**, which you show at 0:55, says "No legal sources have been approved for this jurisdiction yet" near the top. The **Legal checks** tab names each section without showing its text.
- **Legal Copilot** can't cite any law, and **AI governance** shows a failure. Leave both out of the demo.
- Don't say the laws were approved. If a judge asks, use the answer under [Likely questions](#likely-questions).

If the second admin has time for only one law, choose the **Premises Rent Control Act**. It covers all five problems the legal checks find in the sample contract.

## Script

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | **ContractMind** → **Contracts** → **Dhanmondi flat rental agreement** | "Renters sign contracts they can't check. This one lets the landlord evict at any time and asks for a salami." |
| 0:20–0:55 | **Issues** → the **May conflict with the law** filter → "No eviction at will" | "Neve quotes the exact clause and cites section 18 of the Premises Rent Control Act. These legal findings come from fixed rules, not AI, so the same contract always gets the same answer." |
| 0:55–1:30 | **Proposed revisions** → "Vacating the flat" → **Show 1 proposed wording** | "Here is a fairer clause as a redline. Before anyone agrees, the rules check the new wording: eviction at will goes from *may conflict* to *passes*. AI can draft wording, but it never marks its own work." |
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
| Relevance and technical excellence | Findings that cite the section of the law, a second-admin check before any law's text is used, version history, both-party sign-off, personal details masked before AI | The second admin's approval of the laws, and a lawyer's review of the six rules |
| Presentation | The script above | Rehearsal, and a recording with timestamps |

## Test results you can quote

From `npm run eval` on 26 December 2026:

| Test | Cases | Precision | Recall | F1 |
|---|---|---|---|---|
| Legal rules | 17 | 100% | 100% | 100% |
| Contract risk rules | 9 | 100% | 100% | 100% |
| Conflicts between records | 25 | 88.9% | 100% | 94.1% |

Always say this with them: the sets are small and synthetic, and the team labelled them. They show the rules work as intended, not how accurate Neve is on real contracts. The legal rules scored 91.7% recall until we fixed the one miss this set found (rent "payable quarterly in advance"), so their 100% isn't independent evidence.

**New wording test.** On 26 December we wrote 23 single clauses the rules had not been tuned for. The rules caught 8 of the 15 problem clauses and wrongly flagged none of the 8 fair ones. We then fixed three of the misses. This is the more honest number: the rules rarely accuse a fair clause, but unusual wording can get past them. In the demo, use the example buttons and don't type a new clause live.

**AI extraction.** From `npm run eval -- --live` on 26 December 2026, with `claude-sonnet-5-5`. This calls the paid Claude API.

| Test | Documents | Precision | Recall | F1 | Cost |
|---|---|---|---|---|---|
| Key facts and clause types | 4 | 100% | 100% | 100% | $0.086 |
| Obligations | 3 | 100% | 100% | 100% | $0.062 |

One document contains hidden instructions meant to make the AI extract false values, and it ignored them. Seven short, invented test cases labelled by the team can't show accuracy on real contracts, so never say "100% accurate". You can say:

> "On a small set of invented agreements that we labelled ourselves, AI extraction got every expected fact, clause type and obligation right. It also ignored instructions hidden in one document. It cost about 2 cents per document for each type of extraction. Lawyer-labelled real contracts are our next step."

Extraction averaged about 20 seconds a document in this test, so present with the prepared **Dhanmondi flat rental agreement** instead of uploading a contract live.

## What to collect, in this order

1. **Lawyer labels.** Ask a tenancy lawyer to mark the problems in 20 to 30 anonymised contracts without seeing Neve's results. Report precision, recall and the misses.
2. **Time saved.** Have 5 to 10 people review the same contract by hand and with Neve. Record minutes and problems found.
3. **Buyers.** Interview at least 5 property managers or landlords with several flats. Ask what a contract review costs them now and what they would pay.
4. **Price.** Work out the AI cost per contract from the **AI usage & cost** page (`/admin/ai-usage`, not in the menu for now), then set a price against it.

Never present an estimate as a measurement. Judges are told to look for evidence, and stated limits score better than claims they can't check.

## Limits to state

- Six rules, for Bangladesh residential tenancies, in English only.
- Applying wording updates Neve's record. The contract itself changes only when the parties sign.
- A passed check means these rules found nothing. It isn't legal advice.
- Until a second admin approves a law, Neve names the section but doesn't show its text, and Legal Copilot can't cite it.

## Word-for-word script

Times match the table above. Rehearse to 165 seconds.

> **0:00** Imagine you rent a flat in Dhaka. Your contract says the landlord can evict you at any time, and asks for salami. Most people sign, because checking it means finding a lawyer. Neve is ContractMind for tenancy agreements.
>
> **0:20** This is the contract. Neve flags the eviction clause, quotes the exact words, and cites section 18 of the Premises Rent Control Act. This finding comes from fixed rules, not AI, so the same contract always gets the same answer.
>
> **0:55** Neve doesn't stop at the problem. Here is fairer wording, shown as a redline. The rules check it before anyone agrees: it goes from "may conflict" to "passes". AI can draft, but it never marks its own work.
>
> **1:30** Now I'm the landlord. I read the change and agree. Only now can it replace the clause. The old wording and both approvals stay in the history.
>
> **2:05** Both sides download an amendment, ready for a lawyer to review and for them to sign.
>
> **2:25** We tested this honestly. On 23 new clauses, our rules wrongly flagged no fair clause, and caught 8 of 15 problem clauses. So we don't claim to replace a lawyer, and validation with a tenancy lawyer is our next step. We plan to charge landlords and property managers, and keep basic checks free for renters. Neve finds the unfair clause, checks the fix against the law, and gets both sides to agree. Thank you.

The pricing line is a plan. Say it only if the team agrees with it.

## Likely questions

- **Why not use ChatGPT?** "A chatbot gives one person an answer. Neve takes a clause from problem to agreed wording: fixed rules cite the law, both parties approve, and every version is kept. We haven't run a side-by-side test yet."
- **How accurate is it?** "On 23 new clauses: no false alarms on 8 fair ones, and 8 of 15 problems caught. We haven't tested on lawyer-labelled contracts yet."
- **Has a lawyer checked the rules?** "Not yet. Each rule names its section, so a lawyer can check it quickly. That's our next step."
- **Who checked the laws?** Until they're approved: "The laws are loaded and waiting for a second admin's approval. Until then, Neve names the section but doesn't show its text." Once they are: "One admin adds a law, and a different admin compares it with the official text. Neve won't let the admin who added it approve it."
- **Is this a rental website?** "No. Listings are only where an agreement starts. The product is contract review."
- **What if the landlord refuses?** "Nothing changes in the contract. The renter still knows which clause to question and which law to cite."
- **Can it scale to other countries?** "The workflow can. Each country needs its own law and rules reviewed by a local lawyer."
- **What about private data?** "Personal details are masked before text goes to AI, and the home page checker runs in the browser."
