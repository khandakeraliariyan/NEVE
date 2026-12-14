// Sections linked by hand show on the clause like accepted suggestions.
import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

import { manualLegalLinks } from "../src/server/controllers/legalSuggestion.controller.js";

const id = () => new mongoose.Types.ObjectId();

test("a hand-made link is listed as linked, with the section's details", async () => {
    const sourceId = id(), sectionId = id(), clauseId = id(), linkId = id(), takenLinkId = id();
    const SourceModel = {
        find: () => ({ select: () => ({ lean: async () => [{ _id: sourceId, title: "Transfer of Property Act", citation: "Act IV of 1882", version: 1, sections: [{ _id: sectionId, sectionNumber: "108", heading: "Rights and liabilities" }] }] }) }),
    };
    const links = [
        { _id: linkId, fromId: clauseId, toId: sectionId, legalSource: sourceId, relationship: "relates_to" },
        // Created by accepting a suggestion: the suggestion already shows it.
        { _id: takenLinkId, fromId: clauseId, toId: sectionId, legalSource: sourceId, relationship: "cites" },
    ];
    const items = await manualLegalLinks(links, [{ link: takenLinkId, status: "accepted" }], SourceModel);
    assert.equal(items.length, 1);
    assert.equal(String(items[0].clause), String(clauseId));
    assert.equal(items[0].status, "accepted");
    assert.equal(items[0].method, "manual");
    assert.equal(items[0].sectionNumber, "108");
    assert.equal(items[0].sourceTitle, "Transfer of Property Act");
});

test("no hand-made links means nothing extra, without a database read", async () => {
    const SourceModel = { find: () => { throw new Error("should not query"); } };
    assert.deepEqual(await manualLegalLinks([], [], SourceModel), []);
});
