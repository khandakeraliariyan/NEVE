# Legal corpus

Each file here is one legal source, ready to load as a **draft** with
`npm run import-legal-sources`. Nothing in this folder is used by Neve until
an admin has checked the source against the official text and
approved it in the admin console (**Admin → Legal sources**).

| File | Source | Text | Retrieved from |
|---|---|---|---|
| `bd-premises-rent-control-act-1991.json` | Premises Rent Control Act, 1991 (Act No. 3 of 1991), all 36 sections | Unofficial English translation, as published by the South Asia Institute, Heidelberg University (the enacted Bangla text prevails) | Internet Archive copy (2018-07-24) of <http://www.sai.uni-heidelberg.de/workgroups/bdlaw/1991-a03.htm>; the live page is unavailable. **Compare with the official Bangla text, <https://bdlaws.minlaw.gov.bd/act-details-748.html>, before approving.** |
| `bd-transfer-of-property-act-1882-ch5.json` | The Transfer of Property Act, 1882 (Act No. IV of 1882), Chapter V: leases, sections 105-117 | Official English text | Internet Archive copy (2024-08-05) of <https://bdlaws.minlaw.gov.bd/act-48/chapter-details-164.html>; the live page timed out. **Compare with the live page before approving.** |
| `bd-contract-act-1872.json` | The Contract Act, 1872 (Act No. IX of 1872), sections 10, 11, 13-19A, 23, 28, 29, 37, 62 and 74 | Official English text | Internet Archive copy (2026-03-05) of <https://bdlaws.minlaw.gov.bd/act-details-26.html>; the live page timed out. **Compare with the live page before approving.** |
| `bd-registration-act-1908.json` | The Registration Act, 1908 (Act No. XVI of 1908), sections 17, 18, 23, 47 and 49 | Official English text | Internet Archive copy (2025-02-19) of <https://bdlaws.minlaw.gov.bd/act-details-90.html>; the live page timed out. **Compare with the live page before approving.** The Registration (Amendment) Act, 2026 came later; its contents list names none of these sections. |
| `bd-specific-relief-act-1877.json` | The Specific Relief Act, 1877 (Act No. I of 1877), sections 8, 9, 54 and 55 | Official English text | Internet Archive copy (2026-01-24) of <https://bdlaws.minlaw.gov.bd/act-details-36.html>; the live page timed out. **Compare with the live page before approving.** |
| `bd-evidence-act-1872.json` | The Evidence Act, 1872 (Act No. I of 1872), sections 65A, 65B, 85A, 91, 92 and 116 | Official English text | Internet Archive copy (2026-12-22) of <https://bdlaws.minlaw.gov.bd/act-details-24.html>; the live page timed out. **Compare with the live page before approving.** |

Only a few sections of the last four Acts bear on tenancies, so each file holds
a selection. **The development team made that selection, not a lawyer:** someone
with legal training should check which sections are included, as well as their
text, before they are approved. Section 73 of the Contract Act (compensation for
breach) is left out on purpose: its long trading examples pushed rent-law
sections out of Legal Copilot's search results.

## Rules for adding a source

- Neve shows everything in English, so add sources in English: the official
  English text where there is one, otherwise a published English translation.
- Copy the text from the official publisher (the Laws of Bangladesh website,
  run by the Legislative and Parliamentary Affairs Division), or from the
  translation's publisher. Don't paraphrase, translate, summarize or "fix" the
  text, and don't write it from memory or with an AI model.
- Record where and when you copied it in `provenance`. Set `textOrigin` to
  `unofficial_copy` or `unofficial_translation` if it didn't come from the
  official publisher; the review history then says so.
- `topics` on each section are Neve retrieval tags, not part of the law. General
  laws are tagged `other`, so risk findings keep citing the tenancy laws first.
- Add an everyday question for each section to
  `web/test/legalCorpusRetrieval.test.js`. The test fails if Legal Copilot can't
  find a section, or if a new law crowds an older one out.
- A file can't set a status. Imports always create a draft (or, with
  `--submit`, a version in review), and a new version of an existing source
  only when it has no draft or version in review.

## Loading

```bash
cd web
npm run import-legal-sources -- --dry-run legal-corpus/*.json            # validate only
npm run import-legal-sources -- --as admin@example.com --submit legal-corpus/*.json
```

Then another admin opens each source, compares it with the official page,
and approves it. That admin must not be the one the drafts were imported
under (`--as`): NEVE refuses self-approval. Approval makes it available to Legal Copilot, to the legal
references on contract-risk findings, and to the legal rule checks (ComplianceOS).

The legal rule checks (`web/src/server/services/legalRules.service.js`) cite
sections 7, 10, 13, 15, 16, 18 and 23 of the Premises Rent Control Act and
section 106 of the Transfer of Property Act by `sourceKey` and section number.
Keep those keys and numbers when you load a new version; `test/legalRules.test.js`
fails if a rule cites a section that isn't in this folder.

## Known limitations

- The Premises Rent Control Act file is an unofficial English translation.
  The Bangla text is the enacted law and prevails where the two differ. Known
  differences:
  - Section 1(2): the translation says sections 23 to 27 come into force at
    once; the official text deems them in force from 2 January 1991.
  - Section 18(1): clauses (c) and (d) run together on one line, as on the
    source page. The wording is left as published.
- Section 1(2) gives the Act area-by-area and retrospective commencement. The
  file does not record which areas it is in force in; check the gazette
  notifications for the property's area.
