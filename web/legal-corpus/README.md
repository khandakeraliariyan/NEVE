# Legal corpus

Each file here is one legal source, ready to load as a **draft** with
`npm run import-legal-sources`. Nothing in this folder is used by Neve until
an admin has checked the source against the official text and
approved it in the admin console (**Admin → Legal sources**).

| File | Source | Text | Retrieved from |
|---|---|---|---|
| `bd-premises-rent-control-act-1991.json` | Premises Rent Control Act, 1991 (Act No. 3 of 1991), all 36 sections | Unofficial English translation, as published by the South Asia Institute, Heidelberg University (the enacted Bangla text prevails) | Internet Archive copy (2018-07-24) of <http://www.sai.uni-heidelberg.de/workgroups/bdlaw/1991-a03.htm>; the live page is unavailable. **Compare with the official Bangla text, <https://bdlaws.minlaw.gov.bd/act-details-748.html>, before approving.** |
| `bd-transfer-of-property-act-1882-ch5.json` | The Transfer of Property Act, 1882 (Act No. IV of 1882), Chapter V: leases, sections 105-117 | Official English text | Internet Archive copy (2024-08-05) of <https://bdlaws.minlaw.gov.bd/act-48/chapter-details-164.html>; the live page timed out. **Compare with the live page before approving.** |

The Contract Act, 1872 is not included yet: it is long and only a few
sections bear on tenancies, so someone with legal training should choose them.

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
- `topics` on each section are Neve retrieval tags, not part of the law.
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
- Questions in Bangla reach the English texts through a glossary of statutory
  terms and the section topic tags, so they can get broader, less precise
  matches than English questions.
- Section 1(2) gives the Act area-by-area and retrospective commencement. The
  file does not record which areas it is in force in; check the gazette
  notifications for the property's area.
