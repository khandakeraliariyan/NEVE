import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

import {
  retrieveSections,
  SECTIONS_PER_QUESTION,
} from "../src/server/services/legalCopilot.service.js";

// An everyday question about every section of the shipped legal corpus. Legal
// Copilot must give the AI that section among the ones it retrieves, or the
// rule can never be cited.
const QUESTIONS = {
  1: "When did the Premises Rent Control Act 1991 come into force and what is its short title?",
  2: "What is the definition of tenant and landlord under the rent control law?",
  3: "Who appoints the rent controller?",
  4: "How long does the controller take to hear and decide an application?",
  5: "Will the controller give notice to the landlord and tenant before using his powers?",
  6: "Can the rent controller enter and inspect my house?",
  7: "Can my landlord increase the rent above the standard rent?",
  8: "Can the landlord raise the rent after making improvements or supplying furniture?",
  9: "Can rent be increased because the municipal tax went up?",
  10: "Can the landlord ask for salami or a premium when renewing the lease?",
  11: "Is there an exception for long term leases for development or construction?",
  12: "Can a landlord make me buy furniture as a condition of renting?",
  13: "Does my landlord have to give me a rent receipt?",
  14: "How can I get back money I paid that was not legally payable?",
  15: "Who fixes the standard rent and what are the controller's powers?",
  16: "From what date does the standard rent take effect and for how long does it last?",
  17: "Can my belongings be attached or seized under a warrant for unpaid rent?",
  18: "Can I be evicted if I keep paying the rent on time?",
  19: "What can I do if the landlord refuses to accept my rent?",
  20: "My landlord does not accept rent sent by money order, what protection do I have?",
  21: "Can the tenant do repairs and deduct the cost if the landlord refuses to repair?",
  22: "Can the Deputy Commissioner order repairs to a house?",
  23: "What is the penalty for charging rent above the standard rent?",
  24: "What is the punishment if the landlord cuts off water or electricity?",
  25: "What is the penalty for giving a wrong landlord name or address when depositing rent?",
  26: "What is the penalty if the tenant does not hand over vacant possession?",
  27: "What is the penalty if the landlord does not give a rent receipt?",
  28: "How do I file a complaint against my landlord with the controller?",
  29: "Is there a time limit to file a complaint for an offence under the act?",
  30: "Can I appeal against the rent controller's order?",
  31: "How do I get a certified copy of the controller's order?",
  32: "Can I get an electricity connection without my landlord's permission?",
  33: "Does the rent control act apply to houses owned by the government or RAJUK?",
  34: "Who can make rules under the rent control act?",
  35: "What happens to cases started under the 1986 rent control ordinance?",
  36: "Which ordinance does the 1991 rent control act repeal?",
  105: "What is a lease of immoveable property?",
  106: "How long is a monthly lease without a written contract and how much notice is needed to end it?",
  107: "Does a lease for more than one year need a registered written instrument?",
  108: "What are the rights and duties of the lessor and the lessee?",
  109: "If the landlord sells the property, what happens to my lease?",
  110: "Is the first day counted when a lease starts from a particular date?",
  111: "In what ways does a lease come to an end?",
  112: "Is forfeiture waived if the landlord accepts rent after it?",
  113: "Is a notice to quit waived if the landlord later accepts rent?",
  114: "Can I get relief against forfeiture for not paying rent?",
  "114A":
    "Can a tenant get relief against forfeiture for breaking other conditions of the lease?",
  115: "What happens to a sub-lease when the main lease is surrendered or forfeited?",
  116: "What happens if I stay in possession after my lease ends?",
  117: "Do these lease rules apply to agricultural leases?",
};

async function corpusSources() {
  const dir = new URL("../legal-corpus/", import.meta.url);
  const files = (await readdir(dir)).filter((name) => name.endsWith(".json"));
  const sources = [];
  for (const name of files) {
    const parsed = JSON.parse(await readFile(new URL(name, dir), "utf8"));
    for (const [i, source] of (Array.isArray(parsed)
      ? parsed
      : [parsed]
    ).entries()) {
      sources.push({
        ...source,
        _id: `${name}-${i}`,
        sections: source.sections.map((section) => ({
          ...section,
          _id: `${source.sourceKey}#${section.sectionNumber}`,
        })),
      });
    }
  }
  return sources;
}

test("every corpus section has a question, and Copilot retrieves each section for it", async () => {
  const sources = await corpusSources();
  const missed = [];
  for (const source of sources) {
    for (const section of source.sections) {
      const question = QUESTIONS[section.sectionNumber];
      assert.ok(
        question,
        `no question for ${source.sourceKey} section ${section.sectionNumber}`,
      );
      const hits = retrieveSections(sources, question);
      assert.ok(hits.length <= SECTIONS_PER_QUESTION);
      if (!hits.some((hit) => hit.sectionId === section._id))
        missed.push(`${source.sourceKey} §${section.sectionNumber}`);
    }
  }
  assert.deepEqual(missed, []);
});

test("every corpus section is found by searching its own heading", async () => {
  const sources = await corpusSources();
  for (const source of sources) {
    for (const section of source.sections) {
      const hits = retrieveSections(sources, section.heading);
      assert.ok(
        hits.some((hit) => hit.sectionId === section._id),
        `${source.sourceKey} §${section.sectionNumber}`,
      );
    }
  }
});

test("the three spellings of the Bangla final t match each other", async () => {
  const { tokenize } =
    await import("../src/server/services/legalSource.service.js");
  assert.deepEqual(tokenize("ফেরত্"), tokenize("ফেরত"));
  assert.deepEqual(tokenize("ফেরৎ"), tokenize("ফেরত"));
});

test("a follow-up on a new topic still gets its own sections", async () => {
  const sources = await corpusSources();
  const history = [
    {
      role: "user",
      content:
        "If my landlord sells the house, does my lease continue with the new owner?",
    },
  ];
  const hits = retrieveSections(
    sources,
    "Is there a time limit to file a complaint against my landlord for charging extra rent?",
    history,
  );
  const numbers = hits.map((hit) => hit.sectionNumber);
  assert.ok(numbers.includes("29"), numbers.join(", "));
  assert.ok(numbers.includes("23"), numbers.join(", "));
  assert.ok(numbers.includes("109"), numbers.join(", "));
});
