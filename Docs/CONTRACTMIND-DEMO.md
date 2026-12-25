# ContractMind: demo guide

For the team presenting Neve under **Justicesphere AI: ContractMind**: what to show, what to say, and what to leave out.

**The pitch in one line:** Neve finds the unfair clause, checks the fix against the law, and gets both sides to approve it.

**The plan:** six slides with a live demo in the middle, 2 minutes 45 seconds in all. You only need the landlord's account. The renter's fairer wording is already waiting in the sample contract, so there is no second browser to manage.

## Before you present

### After your last rehearsal

1. **Reset the sample contract.** From `web/`, run `npm run seed-demo -- --renter ... --landlord ... --confirm --reset`. This makes a fresh copy of the **Dhanmondi flat rental agreement**, so open it from the list, not from an old link.
2. **Run the risk check.** Open the contract → **Issues** → **Run risk check**. It took 34 seconds on 26 December, so do it now and not in front of the judges. Run it again after every reset, which clears the results, and after the laws are approved, which links the findings to their text.
3. **Save a backup on the laptop:** the slides as a PDF (**Share** → **Export**) and a recording of a full run.

### Ten minutes before

1. Sign in as the landlord, in a browser where no admin is signed in. An admin session takes over from the landlord's.
2. Open **ContractMind** → **Contracts** → **Dhanmondi flat rental agreement** → **Issues**. Click the **May conflict with the law** filter, scroll to the third finding, **No eviction at will**, and leave it there.
3. Set the browser zoom to about 125%, turn notifications off, and close every other window and tab.
4. Open the slides. In the menu beside **Present**, tick **Speaker notes** to get the words and a timer in their own window. Keep that window on the laptop, not on the projector. If both show the same picture, leave it off and print the notes.
5. Practise switching between the slides and the app with Alt + Tab.

### If the laws aren't approved yet

On 26 December 2026, all six laws are loaded on the live site and none is approved, because that takes a second admin. The demo still works: the contract gets the same six legal results, and the eviction finding still names section 18. What changes:

- When you scroll up to download the amendment, the page says "No legal sources have been approved for this jurisdiction yet". Under the clause it says "No legal sources linked or suggested yet".
- **Legal checks** names each section without showing its text, **Legal Copilot** can't cite any law, and **AI governance** shows a failure. Leave all three out.
- Don't say the laws were approved. If a judge asks, use the answer under [Questions judges may ask](#questions-judges-may-ask).

If the second admin has time for only one law, choose the **Premises Rent Control Act**. It covers all five problems the legal checks find in the sample contract.

## What to show and say

The same words are in the speaker notes of the slides.

| Time | Show | Say |
|---|---|---|
| 0:00 | **Slide 1** | "Imagine I own a flat in Dhaka. My contract says I can ask the tenant to leave at any time. That may conflict with the law, and neither of us knew." |
| 0:15 | **Slide 2** | "Neve helps renters and landlords from finding a home to managing the tenancy. The riskiest moment is the contract. That's where ContractMind comes in." |
| 0:27 | **Slide 3** | "It takes four steps. AI reads the contract. Fixed rules check it against the rent law, and they check the fix too. Then people decide. Here it is, live." |
| 0:40 | **The app**, already open on **Issues**. Point at the quoted clause and at section 18. | "This is a sample contract, and I'm the landlord. Neve found this clause. It quotes the exact words and names the law: section 18 of the Premises Rent Control Act. This finding comes from fixed rules, not AI, so the same contract always gets the same answer." |
| 1:02 | Click **Suggest fairer wording for this clause**, then **Show 1 proposed wording**. Scroll down a little. | "My renter has proposed fairer wording. Red is removed, and underlined is new. Before I agree, Neve checks it: from 'may conflict' to 'passes'. AI can draft wording, but it never marks its own work." |
| 1:25 | Click **I agree with this wording**, then **Apply to the clause**, then **Show version history**. | "Nothing changes until both sides agree. The renter already has, and now I do. The old wording and both approvals are kept." |
| 1:45 | Scroll to the top. Click **Download amendment to sign** and open the PDF. | "And here is the amendment, for a lawyer to review and both of us to sign." |
| 1:58 | **Slide 4** | "We tested this honestly. On 23 new clauses, Neve wrongly flagged no fair clause, and caught 8 of 15 problem clauses. So it doesn't replace a lawyer. Next, we want a tenancy lawyer to label real contracts." |
| 2:15 | **Slide 5** | "We plan to charge landlords and property managers. Basic checks stay free for renters. We start in Bangladesh, and Bangla comes next. Bangladeshis abroad can approve changes from anywhere. A new country needs its own law and a local lawyer." |
| 2:35 | **Slide 6**. Stay on it for questions. | "Neve finds the unfair clause, checks the fix against the law, and gets both sides to agree. Thank you." |

Slide 5 is a plan. Say it only if the whole team agrees with it.

## What to leave out

### Don't open

| Leave out | Why |
|---|---|
| **Find Properties** and the listings | Neve starts to look like a rental site, and these are sample listings. |
| The **Contracts** list, while judges are watching | It can hold contracts that aren't part of the demo. Start on **Issues**. |
| **Legal Copilot**, which is also the round button at the bottom right | Until the laws are approved, it has none to cite. |
| The admin pages | **AI governance** shows a failure until the laws are approved, the audit trail is empty, and most users are sample accounts. |
| Your code editor, database, hosting dashboard and chats | They can show passwords. |

### Don't click

| Button | What happens |
|---|---|
| **Run the check again** | Everyone waits about 34 seconds. |
| **Suggest balanced wording** or **Extract clauses** | Everyone waits for the AI. |
| **Dismiss**, on the proposed wording | It turns down the renter's wording, so there is nothing left to approve. |
| **Resolved** or **Not an issue**, on a finding | It closes the finding you are about to explain. |

Don't upload a contract or type a new clause live either. In our own test, unusual wording got past the rules in 7 of 15 problem clauses. If a judge wants to try Neve, open the home page and use the example buttons, such as **Eviction at will**.

### Don't say

| Don't say | Say instead |
|---|---|
| "It's 100% accurate." | "It caught 8 of 15 new problem clauses and wrongly flagged no fair one." |
| "This clause is illegal." | "This clause may conflict with the law." |
| "A lawyer checked it", or "two admins approved the laws" | "The laws are loaded and waiting for a second admin's approval. A lawyer's review is next." |
| "It replaces a lawyer." | "It prepares an amendment for a lawyer to review." |
| "It works in Bangla." | "It reads English contracts today. Bangla is next." |
| Any number of users from the admin pages | "Most accounts on the site are sample data." |
| A price, or "customers want this" | "We plan to charge landlords and property managers. We haven't tested the price or the demand yet." |

## If something goes wrong

In the slides, type a slide's number and press Enter to jump to it. Slides 7 to 10 show the live demo step by step, and the words stay the same.

| Problem | Do this |
|---|---|
| The site is slow, or you are signed out | Type **7** and press Enter. Go through slides 7 to 10, then type **4** and press Enter. |
| **I agree with this wording** isn't there, because someone already used the proposal | Type **9** and press Enter. Slides 9 and 10 show the approval and the amendment. |
| The amendment doesn't open | Type **10** and press Enter. |
| The internet fails | Show the PDF of the slides, or play the recording. |
| It is 2:30 and you are still talking | Type **6** and press Enter, and say the last line. |

## Questions judges may ask

- **Why not use ChatGPT?** "A chatbot gives one person an answer. Neve takes a clause from problem to agreed wording: fixed rules name the law, both parties approve, and every version is kept. We haven't run a side-by-side test yet."
- **How accurate is it?** "On 23 new clauses: no false alarms on 8 fair ones, and 8 of 15 problems caught. We haven't tested on contracts labelled by a lawyer yet." Slide 11 has every result.
- **Who labelled the tests?** "We did, and the sets are small. That's why a tenancy lawyer is next."
- **Has a lawyer checked the rules?** "Not yet. Each rule names its section, so a lawyer can check it quickly. That's our next step."
- **Who checked the laws?** Until they're approved: "The laws are loaded and waiting for a second admin's approval. Until then, Neve names the section but doesn't show its text." Once they are: "One admin adds a law, and a different admin compares it with the official text. Neve won't let the admin who added it approve it."
- **Where is the AI?** "It reads the contract, points out unclear or missing terms, and drafts wording. The legal findings and the check on the fix come from fixed rules."
- **How will you make money?** "Landlords and property managers pay, and basic checks stay free for renters. We haven't set a price. Reading one short test contract cost about 4 US cents in AI, and we'll set the price after talking to property managers."
- **Is this a rental website?** "No. Listings are only where an agreement starts. The product is contract review."
- **What if the landlord refuses?** "Nothing changes in the contract. The renter still knows which clause to question and which law to name."
- **How does it help Bangladeshis abroad?** "An owner abroad can see the problem, approve the fix and download the amendment online."
- **Can it work in other countries?** "The steps can. Each country needs its own law, and rules reviewed by a local lawyer."
- **What about private data?** "ID, passport and phone numbers and email addresses are removed before any text goes to the AI. Names written in the contract aren't. The home page checker runs in the browser."

## Where each judging criterion is covered

The criteria and points come from the event page. The Congress Day guide lists five similar ones, and the same evidence covers them.

| Criterion | Points | Where you cover it | Still missing |
|---|---|---|---|
| Innovation | 20 | "AI can draft wording, but it never marks its own work": separate fixed rules check the draft, then both sides approve it | A side-by-side comparison with a general chatbot on the same contracts |
| Technical execution | 20 | The live demo, findings that name the section of the law, version history, and the tests on slides 4 and 11 | Contracts labelled by a lawyer, and a lawyer's review of the six rules |
| Business and global | 20 | Slide 5 | Customer interviews, a pilot and a price |
| Impact and ethics | 20 | The story on slide 1, people deciding at every step, and the limits on slide 4 | The time real users need to review a contract by hand and with Neve |
| Scalability and NRB | 10 | Slide 5: Bangla next, and owners abroad approving online | Another country's law and rules |
| Presentation | 10 | This script in 2:45 | A rehearsal, and a recording with timestamps |

## Test results you can quote

From `npm run eval` on 26 December 2026:

| Test | Cases | Precision | Recall | F1 |
|---|---|---|---|---|
| Legal rules | 17 | 100% | 100% | 100% |
| Contract risk rules | 9 | 100% | 100% | 100% |
| Conflicts between records | 25 | 88.9% | 100% | 94.1% |

Always say this with them: the sets are small and synthetic, and the team labelled them. They show the rules work as intended, not how accurate Neve is on real contracts. The legal rules scored 91.7% recall until we fixed the one miss this set found (rent "payable quarterly in advance"), so their 100% isn't independent evidence.

**New wording test.** On 26 December we wrote 23 single clauses the rules had not been tuned for. The rules caught 8 of the 15 problem clauses and wrongly flagged none of the 8 fair ones. We then fixed three of the misses. This is the more honest number: the rules rarely accuse a fair clause, but unusual wording can get past them.

**AI extraction.** From `npm run eval -- --live` on 26 December 2026, with `claude-sonnet-5-5`. This calls the paid Claude API.

| Test | Documents | Precision | Recall | F1 | Cost |
|---|---|---|---|---|---|
| Key facts and clause types | 4 | 100% | 100% | 100% | $0.086 |
| Obligations | 3 | 100% | 100% | 100% | $0.062 |

One document contains hidden instructions meant to make the AI extract false values, and it ignored them. Seven short, invented test cases labelled by the team can't show accuracy on real contracts, so never say "100% accurate". You can say:

> "On a small set of invented agreements that we labelled ourselves, AI extraction got every expected fact, clause type and obligation right. It also ignored instructions hidden in one document. It cost about 2 cents per document for each type of extraction. Lawyer-labelled real contracts are our next step."

Extraction averaged about 20 seconds a document in this test, so present with the prepared **Dhanmondi flat rental agreement** instead of uploading a contract live.

## Limits to state

- Six rules, for Bangladesh residential tenancies, in English only.
- Applying wording updates Neve's record. The contract itself changes only when the parties sign.
- A passed check means these rules found nothing. It isn't legal advice.
- Until a second admin approves a law, Neve names the section but doesn't show its text, and Legal Copilot can't cite it.

## What to collect next, in this order

1. **Lawyer labels.** Ask a tenancy lawyer to mark the problems in 20 to 30 anonymised contracts without seeing Neve's results. Report precision, recall and the misses.
2. **Time saved.** Have 5 to 10 people review the same contract by hand and with Neve. Record minutes and problems found.
3. **Buyers.** Interview at least 5 property managers or landlords with several flats. Ask what a contract review costs them now and what they would pay.
4. **Price.** Work out the AI cost per contract from the **AI usage & cost** page (`/admin/ai-usage`, not in the menu for now), then set a price against it.

Never present an estimate as a measurement. Judges are told to look for evidence, and stated limits score better than claims they can't check.
