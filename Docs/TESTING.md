# NEVE manual test plan

A step-by-step walkthrough of every feature, role by role. Work through it
in order: later steps use records made in earlier ones (the landlord's
listing, the renter's inquiry, the shared agreement).

Tick each box as you go. Next to every step, **Expect** says what should
happen. If it doesn't, note the step number, what you saw, and any red
error in the browser console or in the `npm run dev` terminal.

NEVE has **three roles**: renter, landlord and admin.

---

## 0. Before you start

### 0.1 Setup

- [ ] **0.1.1** MongoDB is running, and `web/.env` points at a **local** database (never test on live data).
- [ ] **0.1.2** `web/.env` has the Firebase settings, `ANTHROPIC_API_KEY` (AI features) and the `R2_*` settings (file uploads).
- [ ] **0.1.3** From `web/`, run `npm run dev` and open <http://localhost:5173>.
      **Expect:** the home page loads.
- [ ] **0.1.4** Open <http://localhost:5173/api/v1/health/status>.
      **Expect:** the database, Firebase, storage and AI are all reported as working.
- [ ] **0.1.5** Optional: set `API_RATE_LIMIT=2000` in `web/.env` and restart, so a long test session doesn't hit "Too many requests".

### 0.2 Test accounts

You need four accounts. Use a separate browser profile, or a private window, for each role so you can stay signed in to all of them.

| Account | How to create it |
|---|---|
| **Renter** | Sign up in the app (step 2.1). |
| **Landlord** | Sign up in the app (step 3.1). |
| **Admin A** | `npm run create-admin -- --email admin-a@example.com --name "Admin A"` |
| **Admin B** | `npm run create-admin -- --email admin-b@example.com --name "Admin B"`, or invite from Admin A in step 4.3. |

Two admins are needed because an admin can't approve a legal source they created.

### 0.3 Test data

- [ ] **0.3.1** Import the legal corpus as Admin A:
      `npm run import-legal-sources -- --as admin-a@example.com --submit legal-corpus/*.json`
      **Expect:** six sources created "in_review".
- [ ] **0.3.2** Optional: add 20 demo listings with `npm run seed-listings -- --confirm`.
- [ ] **0.3.3** Have ready: two or three photos (JPEG/PNG), one PDF, and a short agreement saved as a `.txt` or PDF file. Write it with a rent amount, a deposit, a notice period and one unfair-sounding term, such as "the landlord may keep the full deposit for any reason".

---

## 1. Public pages (signed out)

- [ ] **1.1** Open the home page and click **Try a clause** in the top menu. Try each example, **Show fairer wording**, then paste your own clause.
      **Expect:** each example is flagged with the law cited, and its fairer wording passes. No sign-in is needed. **How it works** shows the four steps: Contract, Issues, Proposed revisions, Approval.
- [ ] **1.2** Click **Find Homes**.
      **Expect:** a list of listings, with filters.
- [ ] **1.3** Apply filters (city, budget, bedrooms), then **Apply filters**.
      **Expect:** the results narrow. Impossible filters show "No homes match these filters".
- [ ] **1.4** Use the map and **Search within 5 km of map center**.
      **Expect:** only nearby listings are shown. Place and street names on the map are in English.
- [ ] **1.5** Open a listing.
      **Expect:** photos, rent, costs, amenities and the landlord card.
- [ ] **1.6** On the listing, open **True cost**.
      **Expect:** monthly cost, move-in cash and lease cost, with a "Not a quote" note.
- [ ] **1.7** On the listing, open **Neighborhood**.
      **Expect:** nearby places and travel times, with place names in English (a place named only in Bangla shows its kind, such as "Bank"). If OpenStreetMap is down, a clear "unavailable, try again" message appears and nothing crashes.
- [ ] **1.8** Go back and add two listings to **Compare**, then open **Compare**.
      **Expect:** a side-by-side comparison.
- [ ] **1.9** Click the landlord's name on a listing.
      **Expect:** the public profile shows a name, badges and stats, with no email or phone number.
- [ ] **1.10** Open `/privacy`.
      **Expect:** the privacy policy loads.
- [ ] **1.11** Try a signed-in page while signed out, such as `/renter` or `/admin`.
      **Expect:** you are sent to sign in.
- [ ] **1.12** Open a page that doesn't exist, such as `/nothing-here`.
      **Expect:** a friendly "not found" page.

---

## 2. Renter

### 2.1 Account

- [ ] **2.1.1** **Sign up** with email (or Google) and choose **Renter** on **Complete your profile**.
      **Expect:** you land on the renter **Dashboard**.
- [ ] **2.1.2** Check the sidebar. Click each heading: its pages slide open and the other headings close.
      **Expect:** Dashboard · ContractMind (Contracts, Open issues, Legal checks, Invitations) · Legal help (Legal Copilot) · Discovery & saved · Communications · Account (Notifications, Verification, Settings).
- [ ] **2.1.3** **Settings**: change the display name and phone, write a bio, fill the renter details and emergency contact, then **Save details**.
      **Expect:** saved, and still there after reload.
- [ ] **2.1.4** **Settings**: change the privacy switches (photo, badges, bio). Open your public profile with **View public page**.
      **Expect:** hidden items don't show.
- [ ] **2.1.5** **Settings**: check the sessions and login history.
      **Expect:** the current session is listed.
- [ ] **2.1.6** Sign out, then sign in again.
      **Expect:** you return to the dashboard.

### 2.2 Discovery and saved items

- [ ] **2.2.1** On a listing, save it (heart/save button). Open **My favorites**.
      **Expect:** the listing is there.
- [ ] **2.2.2** Run a search, then **Save search**. Open **Saved searches**, edit the search, and delete it.
      **Expect:** each change sticks.
- [ ] **2.2.3** **Smart recommendations**: click **Set preferences**, fill budget and area, and save.
      **Expect:** matches with explained scores.
- [ ] **2.2.4** With two or more matches, run the AI ranking.
      **Expect:** a ranked list with reasons. With fewer than two, a message asks for more matches.
- [ ] **2.2.5** **Dashboard**.
      **Expect:** recently viewed homes, saved homes and open items.

### 2.3 Inquiries and viewings (do 3.2 first so a landlord listing exists)

- [ ] **2.3.1** On the landlord's listing, **Send an inquiry** with a question.
      **Expect:** it appears under **Inquiries**.
- [ ] **2.3.2** When the landlord replies (3.4.1), open the inquiry and **Send reply**.
      **Expect:** the thread updates, and a notification arrives.
- [ ] **2.3.3** On the listing, **Request a viewing** with a date and time.
      **Expect:** it appears under **Viewing requests** as pending.
- [ ] **2.3.4** After the landlord confirms (3.4.2), reschedule it.
      **Expect:** the status changes, and the landlord is notified.
- [ ] **2.3.5** After the viewing time has passed and it is marked done, **Leave a review** on the listing.
      **Expect:** the review appears on the listing.
- [ ] **2.3.6** On a listing, report it (**Send report**) with a reason.
      **Expect:** a confirmation, and the report reaches Admin → Moderation (4.4.2).

### 2.4 Verification

- [ ] **2.4.1** **Verification** → **Send verification email**.
      **Expect:** an email arrives (if email is set up). After you click the link, **Refresh status** shows the email as verified.
- [ ] **2.4.2** **Verify identity**: upload an ID image, enter an ID number and date of birth, and submit.
      **Expect:** the request shows as pending in the requests table.
- [ ] **2.4.3** Check that no "Professional credentials" check is offered.
      **Expect:** only Email and Identity are listed.

---

## 3. Landlord

### 3.1 Account

- [ ] **3.1.1** Sign up and choose **Landlord** (property owner).
      **Expect:** the landlord **Dashboard**.
- [ ] **3.1.2** Check the sidebar. Click each heading: its pages slide open and the other headings close.
      **Expect:** Dashboard · ContractMind (… **Invite a renter**) · Legal help · Portfolio & assets (My properties, Create property, Listing warnings) · Tenants & engagement (Inquiries, Viewing management) · Account.
- [ ] **3.1.3** **Settings**: fill the contact address and contact hours, then **Save details**.
      **Expect:** the contact hours show on your public profile, and the address doesn't.

### 3.2 Listings

- [ ] **3.2.1** **Create property**: fill every step (title, address, rent, deposit, service charge, rooms, amenities) and save as a draft.
      **Expect:** the draft is listed under **My properties**.
- [ ] **3.2.2** **Media & floor plans**: upload two photos, set a cover, and remove one (**Remove photo**).
      **Expect:** the thumbnails update. A photo over the size limit is refused with "This file is too large. It can be at most 5 MB."
- [ ] **3.2.3** **Publish listing**.
      **Expect:** the listing becomes visible on **Find Homes** when signed out.
- [ ] **3.2.4** **Edit listing**: change the rent and save.
      **Expect:** the public page shows the new rent.
- [ ] **3.2.5** Pause the listing, then publish it again.
      **Expect:** it is hidden from the public while paused.
- [ ] **3.2.6** **Claims & evidence** (`/listings/[id]/claims`): **Add claim** with a document.
      **Expect:** the claim is "Unreviewed", and renters see only the outcome.
- [ ] **3.2.7** **Listing warnings**.
      **Expect:** any inconsistencies (for example rent versus description) are listed with explanations.
- [ ] **3.2.8** Verify ownership on **Verification** (property ownership card) with a document.
      **Expect:** a pending ownership request.

### 3.3 Dashboard

- [ ] **3.3.1** **Dashboard**.
      **Expect:** listing views, inquiries, viewings and response rate.

### 3.4 Inquiries and viewings

- [ ] **3.4.1** **Inquiries**: open the renter's inquiry and reply.
      **Expect:** the renter is notified.
- [ ] **3.4.2** **Viewing management**: confirm the renter's request, and later confirm the rescheduled time.
      **Expect:** both sides see the new status.
- [ ] **3.4.3** Try to mark a viewing done before its time.
      **Expect:** refused. After the time has passed it works, and a request that was never answered can only be declined.
- [ ] **3.4.4** Reply to the renter's review on the listing.
      **Expect:** the reply shows under the review.
- [ ] **3.4.5** When the renter reports the listing, add your side to the report.
      **Expect:** admins see the reply.

---

## 4. Admin

### 4.1 Sign in

- [ ] **4.1.1** Open `/admin/sign-in` and sign in as Admin A.
      **Expect:** **Platform health**.
- [ ] **4.1.2** Try the normal `/sign-in` with the admin email.
      **Expect:** a message that admins must use the admin portal.
- [ ] **4.1.2b** Sign out of the admin portal, then open `/admin` again.
      **Expect:** the admin sign-in page. Signing out ends the session on the server, so a copied session cookie stops working too.
- [ ] **4.1.3** Check the sidebar.
      **Expect:** Trust & safety (Moderation, Verification queue) · People & content (Users, Account appeals, Legal sources) · System governance (**AI governance**, Platform health, Audit trail, Security & incidents, Data retention, System jobs & delivery, System errors, Platform settings, **AI oversight**, AI evaluations).
- [ ] **4.1.3b** Click each sidebar heading.
      **Expect:** its pages slide open and the other headings close. Clicking an open heading closes it, and opening a page leaves its own heading open.
- [ ] **4.1.4** Confirm there is no "Legal reviewers" item, and that `/admin/reviewers`, `/legal-review` and `/cases` show "not found".

### 4.2 Platform health

- [ ] **4.2.1** **Platform health**.
      **Expect:** user counts by role (renters · landlords · admins, with no reviewers), tenancies, pending verifications and AI summary.

### 4.3 Users

- [ ] **4.3.1** **Users**: search for the renter by name, then filter by role.
      **Expect:** the role filter offers renter, landlord and admin only.
- [ ] **4.3.2** **+ Add admin account**: create Admin B (if not created by script).
      **Expect:** a setup link (emailed, or shown once). Open it in a private window, choose a password, and sign in as Admin B.
- [ ] **4.3.3** Try to add an admin with the renter's email.
      **Expect:** refused, because the email already has a renter account.
- [ ] **4.3.4** On a renter with no agreements, click **Make landlord**, then switch back.
      **Expect:** both work, and the user is notified.
- [ ] **4.3.5** Deactivate the renter with a reason.
      **Expect:** the renter is signed out and sees a suspended screen.
- [ ] **4.3.6** As the suspended renter, submit an appeal.
      **Expect:** it appears in **Account appeals**.
- [ ] **4.3.7** **Account appeals**: accept the appeal (**Accept & reactivate**).
      **Expect:** the renter can use the app again.
- [ ] **4.3.8** Try to deactivate yourself or another admin.
      **Expect:** not offered, or refused.

### 4.4 Trust and safety

- [ ] **4.4.1** **Verification queue**: open the renter's identity request.
      **Expect:** the full ID number is shown only here (and the view is logged). Approve it, and the renter's Verification page shows Identity verified.
- [ ] **4.4.2** Approve or reject the landlord's ownership request with a note.
      **Expect:** the landlord sees the outcome and note.
- [ ] **4.4.3** **Moderation**: open the renter's listing report and resolve it.
      **Expect:** the report closes.
- [ ] **4.4.4** **Moderation**: **Suspend listing**.
      **Expect:** it disappears from public search, and the landlord can't republish it. Then **Restore listing**.
- [ ] **4.4.5** **Moderation**: **Check for duplicate listings**.
      **Expect:** a result list, or "nothing found".
- [ ] **4.4.6** Review the landlord's listing claim.
      **Expect:** marked Supported, Contradicted or Inconclusive, and the landlord sees the note.

### 4.5 Legal sources (needs Admin A and Admin B)

- [ ] **4.5.1** As Admin A, open **Legal sources**. The imported sources are "in review".
      **Expect:** Admin A sees "You drafted this source, so another admin must approve…" and no Approve button.
- [ ] **4.5.2** As Admin B, open the same source and compare the text with the official page.
- [ ] **4.5.3** As Admin B, click **Request changes** with a note.
      **Expect:** the source goes back to draft, and Admin A gets a notification with the note.
- [ ] **4.5.4** As Admin A, **Submit for review** again. As Admin B, **Approve**.
      **Expect:** approved, and the other admins are notified that it was published.
- [ ] **4.5.5** Approve the other sources the same way.
- [ ] **4.5.6** As Admin A, click **New source** and create a small test source, then submit it. As Admin B, **Reject** it.
      **Expect:** it shows as rejected.
- [ ] **4.5.7** Flag an approved source (reason and note).
      **Expect:** the other admins get a notification, and the flag can be resolved.
- [ ] **4.5.8** **New version** of an approved source, then submit and approve it.
      **Expect:** it replaces the earlier version.
- [ ] **4.5.9** Retire a test source.
      **Expect:** an "outdated citations" check runs. If any Copilot answers or agreements cite it, admins get a citation-review notification.

### 4.6 AI oversight, evaluations and usage

- [ ] **4.6.1** **AI oversight**: after a renter reports a Copilot answer (5.2.4), the report is listed.
      **Expect:** the question and answer are shown but not the agreement. Mark it reviewed.
- [ ] **4.6.2** **AI oversight**.
      **Expect:** the Legal Copilot quality figures load.
- [ ] **4.6.3** **AI evaluations**: run `npm run eval -- --save`, then reload.
      **Expect:** the run is listed. Open it to see scores per task, and the other admins get a notification.
- [ ] **4.6.4** **AI usage & cost**.
      **Expect:** AI calls made during this test, with model, tokens and cost.

### 4.7 Governance and system

- [ ] **4.7.0** **AI governance**.
      **Expect:** 14 controls in three groups (AI, legal sources, data and security), each marked Pass, Needs attention, Fails or Not enough records, with the records behind it in plain words and an **Open the records** link. Failing controls are listed first under **Alerts**, each with what to do.
- [ ] **4.7.0a** **AI governance** after 4.6.3 (`npm run eval -- --save`).
      **Expect:** the scores table shows the run for each task, with the previous run beside it. A task whose score fell more than 2 points from its previous run is marked **Dropped**, and the regression control fails.
- [ ] **4.7.0b** **AI governance** after 4.5 (two-person approval).
      **Expect:** "Every approved source was checked by a second admin" passes. The legal-source counts match **Legal sources**.
- [ ] **4.7.0c** **AI governance** after 4.6.1 (a reported answer left unreviewed).
      **Expect:** "Reported Copilot answers are reviewed" needs attention until it is marked reviewed.
- [ ] **4.7.0d** **AI governance**: switch between 7, 30 and 90 days, then **Download PDF report**.
      **Expect:** the counts change with the window. The PDF lists every control with its status and evidence, and the alerts.
- [ ] **4.7.1** **Audit trail**.
      **Expect:** your admin actions are listed, and the hash-chain check reports intact.
- [ ] **4.7.2** **Security & incidents**: **Record incident**, update it, and close it.
      **Expect:** each change is logged. The role filter has no "legal reviewer".
- [ ] **4.7.3** **Data retention**: preview a purge (**Dry run**).
      **Expect:** counts only, nothing deleted.
- [ ] **4.7.4** **System jobs & delivery**: run **Send due reminders**.
      **Expect:** the run is recorded. With R2 set up, **Back up now** creates a backup.
- [ ] **4.7.5** **System jobs & delivery**: check email deliveries.
      **Expect:** sent or failed emails with reasons.
- [ ] **4.7.6** **System errors**.
      **Expect:** loads. Note any errors produced during this test.

### 4.8 Platform settings

- [ ] **4.8.1** Turn on an announcement banner and save. Sign out.
      **Expect:** the banner shows on public pages. Then turn it off.
- [ ] **4.8.2** **Legal Copilot is available to**: untick Landlords and save.
      **Expect:** the landlord can no longer use Legal Copilot. Tick it again.
- [ ] **4.8.3** Check that there are no "Legal reviewers can…" switches and no "Legal reviewers" choice.
- [ ] **4.8.4** Close landlord sign-ups.
      **Expect:** a new sign-up can't choose landlord. Reopen them.
- [ ] **4.8.5** Preview an email template.
      **Expect:** the preview renders.
- [ ] **4.8.6** Edit the privacy policy text and save.
      **Expect:** the version number goes up, and `/privacy` shows the new text.

---

## 5. Tenancy and legal intelligence (renter and landlord together)

Use the renter and landlord from sections 2 and 3, with an inquiry between them.

### 5.1 Start a tenancy record

- [ ] **5.1.1** Landlord: **Invite a renter**. Choose the property, enter the renter's email, a record title, optional dates and amounts, and the agreement file. Then **Send invitation**.
      **Expect:** the renter is notified.
- [ ] **5.1.2** Renter: open **Invitations**, then the invitation, and **Accept and start the record**.
      **Expect:** a shared agreement appears under **Agreements & evidence** for both people.
- [ ] **5.1.3** Alternative path: from **Agreements & evidence**, click **+ New agreement**, choose the related inquiry, upload the agreement file and **Create agreement**.
      **Expect:** the agreement is created.
- [ ] **5.1.4** Decline a second invitation.
      **Expect:** the landlord sees it was declined.
- [ ] **5.1.5** Open the agreement. Check the tabs **Overview, Obligations, Payments, Activity**.
      **Expect:** there is no "Sharing" tab.

### 5.2 Legal Copilot

- [ ] **5.2.2** **Legal Copilot** → **New conversation** (general). Ask "How much advance rent can a landlord take?"
      **Expect:** an answer with citations to approved sections. Clicking a citation shows the section text and "approved [date]".
- [ ] **5.2.3** New conversation linked to the agreement. Ask about the deposit clause.
      **Expect:** the answer cites both the agreement and the law.
- [ ] **5.2.4** Report one answer as wrong.
      **Expect:** "A Neve admin sees your question and this answer, but not your agreement". The report reaches AI oversight (4.6.1).
- [ ] **5.2.5** On any workspace page, open the floating **Legal Copilot** button.
      **Expect:** a chat panel opens. On an agreement page it is linked to that agreement. It is hidden on `/copilot`.
- [ ] **5.2.6** Export a conversation.
      **Expect:** a file downloads.
- [ ] **5.2.7** On the agreement from 5.5.5, open **Legal checks** → **Ask Legal Copilot**.
      **Expect:** Legal Copilot opens with "Is my agreement legal under the rent law?" in the box, not yet sent, and the agreement starters first ("Is my agreement legal under the rent law?", "Who is responsible for repairs under my agreement?", "What does 'security deposit' mean in my agreement?"). Send it.
      **Expect:** the answer names the advance and salami checks as possibly conflicting with sections 10(b) and 10(a), cites those sections and the clauses, and doesn't call anything "illegal".
- [ ] **5.2.8** Ask the same question in Bangla.
      **Expect:** it isn't sent to the AI: "Please write your question in English: Legal Copilot reads and answers English only." The question stays in the box.
- [ ] **5.2.9** Without `ANTHROPIC_API_KEY` set, ask "Is my agreement legal?" in a conversation linked to that agreement.
      **Expect:** an answer badged **From Neve's legal rule checks (AI unavailable)** that lists the checks by result, cites their sections and clauses, and suggests follow-up questions. A question that isn't about legality ("Who pays for repairs?") still gets keyword matches only.
- [ ] **5.2.10** On a check that may conflict, open **Details** → **Ask Legal Copilot about this**.
      **Expect:** the question in the box quotes the check's title and summary.

### 5.3 Clauses (ContractMind)

- [ ] **5.3.1** Agreement → **Clauses** → **Extract clauses**.
      **Expect:** proposed clauses, each quoting the document. Scanned files are OCR'd. A document in Bangla is refused: "This document is in Bangla. Neve reads documents in English only, so upload an English version."
- [ ] **5.3.2** Confirm one clause, edit one, and **+ Add clause** by hand.
      **Expect:** each shows who added it and when.
- [ ] **5.3.3** **Suggest sources for all clauses** or **Find sources to link**.
      **Expect:** approved legal sections are suggested. Accept one, and dismiss one.
- [ ] **5.3.4** On the unfair clause, **Suggest balanced wording**.
      **Expect:** an AI suggestion with reasons and sources.
- [ ] **5.3.5** The renter agrees with the suggestion and the landlord agrees too.
      **Expect:** "Both parties agree". There is no "Assess this suggestion" button. The clause hasn't changed yet.
- [ ] **5.3.6** Open the proposed wording and read "If you apply this wording".
      **Expect:** removed words struck through, added words underlined, and each affected legal check shown before and after.
- [ ] **5.3.7** Before the other party agrees, look for **Apply to the clause**. Look again after both agree, and apply it.
      **Expect:** the button appears only after both agree. The clause then shows the new wording and "Version 2", and **Show version history** shows the old wording and who approved the change.
- [ ] **5.3.8** **Propose your own wording** on a clause, then sign in as the other party.
      **Expect:** a notification, and "Waiting for your answer" on the clause. Other open proposals become "Out of date" once one is applied.
- [ ] **5.3.9** **Download amendment to sign**.
      **Expect:** a PDF with the original and new wording, both approvals, the legal checks and signature lines.

### 5.4 Risk check

- [ ] **5.4.1** Agreement → **Risk check** → **Run risk check**.
      **Expect:** findings (ambiguous, missing, one-sided, contradictory terms), each with the clause quote, why it was flagged, legal references, and a decision trace.
- [ ] **5.4.1a** On an agreement asking for 3 months' rent as advance, **Run risk check** again.
      **Expect:** a finding "May conflict with the law: Advance rent of one month at most" with the **Legal rule** and **Rent law** badges, section 10 of the Premises Rent Control Act as its legal source, and links to suggest fairer wording for the clause and to the agreement's Legal checks.
- [ ] **5.4.2** Mark one finding resolved with a note, and dismiss another.
      **Expect:** statuses update. Filters show active versus resolved and dismissed.
- [ ] **5.4.3** **Download PDF report**.
      **Expect:** a PDF with the findings.
- [ ] **5.4.4** Check that no "Add a reviewer view" button exists.

### 5.5 Obligations and payments

- [ ] **5.5.1** **Obligations** tab: **Add obligation** (for example "Pay rent by the 5th"), then **Mark as completed**.
      **Expect:** it shows on **Legal checks → Obligations** for both people.
- [ ] **5.5.2** Review the obligations proposed by the AI extraction: accept one and reject one.
- [ ] **5.5.3** **Payments** tab: **Record payment** with a receipt, and choose who paid it (**Paid by**).
      **Expect:** the row says who paid, and the other party can dispute it. Dispute it as the other party.
- [ ] **5.5.4** **Legal checks → Obligations**.
      **Expect:** due and overdue items across agreements.
- [ ] **5.5.5** On an agreement with 3 months' rent as advance, a clause asking for salami and a rent payment without a receipt, open the **Legal checks** tab.
      **Expect:** "Advance rent of one month at most" and "No salami, premium or extra deposit" show **May conflict with the law**, citing sections 10(b) and 10(a) of the Premises Rent Control Act; "A signed receipt for every rent payment" shows **Needs review**. Each check opens to the values used, the clauses, and the approved section text.
- [ ] **5.5.6** **Payments** tab: on the rent payment marked **No receipt**, **Attach receipt**.
      **Expect:** the receipt opens from the row, the Legal checks tab count drops by one, and the agreement's Activity shows the receipt being added.
- [ ] **5.5.7** **Legal checks → Legal checks**.
      **Expect:** totals across agreements, the checks needing attention most serious first, and links that open each agreement's Legal checks tab.

### 5.6 Documents

- [ ] **5.6.1** **Documents**: **Add document** (category, visibility "private").
      **Expect:** the other party can't see it.
- [ ] **5.6.2** Add a "shared" document.
      **Expect:** the other party sees it, can acknowledge or respond, and the hash is shown.
- [ ] **5.6.3** Upload a new version.
      **Expect:** the earlier version stays readable.

### 5.7 Condition reports

- [ ] **5.7.1** **Condition reports**: create a move-in report. Add room entries with condition and photos, and a meter reading.
- [ ] **5.7.2** The other party disputes one entry.
      **Expect:** it is marked disputed. Nobody can confirm or dispute an entry they recorded themselves.
- [ ] **5.7.3** Create a move-out report, then **Compare move-in vs move-out**.
      **Expect:** the differences are highlighted.

### 5.8 Maintenance

- [ ] **5.8.1** Renter: open a repair request (what needs fixing, where, category, priority, photos).
      **Expect:** the landlord is notified.
- [ ] **5.8.2** Landlord: **Post update**, add a contractor (name and phone), change the status, and set who pays.
      **Expect:** the renter sees each update.
- [ ] **5.8.3** Mark it completed, then move it back to in progress.
      **Expect:** it is open again, without a completion date.

### 5.9 Evidence graph and integrity

- [ ] **5.9.1** **Evidence graph**: **Add evidence link** (for example a photo supports a clause). The other party clicks **Confirm this link**.
- [ ] **5.9.2** **Suggest links**.
      **Expect:** AI-suggested links you can accept or reject.
- [ ] **5.9.3** Check that conflicts (for example rent in the listing versus the agreement versus payments) appear with each value and its source. Mark one "not an issue" with a reason.
- [ ] **5.9.4** Run the integrity check.
      **Expect:** the audit chain is valid.
- [ ] **5.9.5** **Download PDF report** (evidence report).

### 5.10 Open issues

- [ ] **5.10.1** **Open issues**.
      **Expect:** one prioritized list of open findings, conflicts and missing records across agreements, each linking to its source.
- [ ] **5.10.2** Filter by Open, Awaiting review, and Resolved & dismissed.
      **Expect:** counts match.
- [ ] **5.10.3** With an agreement asking for 3 months' rent as advance, open **Open issues**.
      **Expect:** "May conflict with the law" items come first in their priority, with the **Legal rule** and **Rent law · s.10(b)** badges and a "Why it's ranked here" line; each links to the agreement's Legal checks tab. A legal_conflict finding from an earlier risk check isn't listed twice.
- [ ] **5.10.4** Mark that legal item **Not an issue** with a reason (for example "The Rent Controller approved the advance"), then change the advance to one month's rent on the agreement.
      **Expect:** the item moves to Resolved & dismissed with the reason, and the agreement's Activity shows legal_check_dismissed. After the change the item no longer appears at all.

### 5.11 Dispute cases

- [ ] **5.11.1** Agreement → **Dispute cases** → **+ Open new case** with a title and summary.
      **Expect:** the description reads "Collect the records behind a disagreement into one dossier…". There is no "Legal reviewers" sharing box.
- [ ] **5.11.2** **Add issue** with an amount, then remove one issue.
- [ ] **5.11.3** **Save private draft** of a statement, then **Share statement**.
      **Expect:** the confirmation mentions only "the other party", and the other party sees only shared statements.
- [ ] **5.11.4** **Review evidence**: **Add to case** files from the agreement, view them in the viewer, and remove one.
      **Expect:** removed files show under "Removed (kept for history)". Only the person who added a file can remove it, so the other party sees no **Remove from case** button on it.
- [ ] **5.11.5** **Download case report (PDF)**.
- [ ] **5.11.6** Close the case.
      **Expect:** it can't be edited, and files can't be added or removed.

---

## 6. Notifications and privacy (any non-admin user)

- [ ] **6.1** **Notifications**: check the unread count, mark one read, then **mark all read**.
- [ ] **6.2** Change notification preferences (for example turn off email for inquiries).
      **Expect:** the change is saved.
- [ ] **6.3** **Settings** → **Download my data**.
      **Expect:** a JSON file with your profile, inquiries, agreements, cases and so on, with no reviewer sharing lists.
- [ ] **6.4** Request deletion of a document. As an admin, **Approve and delete** it under Data retention or privacy requests.
      **Expect:** the requester is notified.
- [ ] **6.5** Check the sensitive-access log in Settings.
      **Expect:** it shows when an admin viewed your ID.
- [ ] **6.6** Use a throwaway account to **Delete my account**.
      **Expect:** you are signed out and the account can't sign in again.

---

## 7. Access checks (security)

Each of these should be **refused** or redirected, never show data:

- [ ] **7.1** Renter opens `/listings/new` or `/admin`.
      **Expect:** "not allowed", or a redirect.
- [ ] **7.2** Landlord opens `/saved` or `/recommendations`.
      **Expect:** "not allowed".
- [ ] **7.3** A third renter (not on the agreement) pastes the agreement URL `/agreements/<id>`.
      **Expect:** "not found".
- [ ] **7.4** The same third renter pastes a case URL `/cases/<id>`.
      **Expect:** "not found".
- [ ] **7.5** The renter calls `GET /api/v1/admin/users` in the browser.
      **Expect:** 401 or 403.
- [ ] **7.6** Signed out, call `GET /api/v1/tenancy/agreements`.
      **Expect:** 401.
- [ ] **7.7** Admin opens a renter-only page such as `/renter`.
      **Expect:** refused or redirected to the admin console.

---

## 8. After the test

- [ ] **8.1** In `web/`, run `npm test`, `npm run lint` and `npm run build`.
      **Expect:** all pass.
- [ ] **8.2** Note the date, the commit (`git log -1 --oneline`) and any failures below.

| Step | What happened | Console/terminal error |
|---|---|---|
| | | |
