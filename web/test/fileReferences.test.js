import assert from "node:assert/strict";
import test from "node:test";

import ConditionReport from "../src/server/models/ConditionReport.js";
import EvidenceLink from "../src/server/models/EvidenceLink.js";
import LegalSource from "../src/server/models/LegalSource.js";
import ListingWarning from "../src/server/models/ListingWarning.js";
import MaintenanceRequest from "../src/server/models/MaintenanceRequest.js";
import Property from "../src/server/models/Property.js";
import TenancyAgreement from "../src/server/models/TenancyAgreement.js";
import TenancyCase from "../src/server/models/TenancyCase.js";
import TenancyDocument from "../src/server/models/TenancyDocument.js";
import TenancyEvidenceLink from "../src/server/models/TenancyEvidenceLink.js";
import TenancyInvitation from "../src/server/models/TenancyInvitation.js";
import User from "../src/server/models/User.js";
import VerificationRequest from "../src/server/models/VerificationRequest.js";
import { isFileReferenced } from "../src/server/services/retentionPurge.service.js";

const MODELS = [
    ConditionReport,
    EvidenceLink,
    LegalSource,
    ListingWarning,
    MaintenanceRequest,
    Property,
    TenancyAgreement,
    TenancyCase,
    TenancyDocument,
    TenancyEvidenceLink,
    TenancyInvitation,
    User,
    VerificationRequest,
];
const FILE_ID = "507f1f77bcf86cd799439099";

// Every field path a filter mentions, with $or branches flattened.
function paths(filter) {
    return Object.entries(filter).flatMap(([key, value]) =>
        key === "$or" ? value.flatMap(paths) : [key]
    );
}

// Mocks every model's exists(); `holder` says which model and path hold the file.
function mockReferences(t, holder = null) {
    const queried = [];
    for (const Model of MODELS) {
        t.mock.method(Model, "exists", async (filter) => {
            const fields = paths(filter);
            queried.push(...fields.map((field) => `${Model.modelName}.${field}`));
            return holder && Model.modelName === holder.model && fields.includes(holder.path) ? { _id: "x" } : null;
        });
    }
    return queried;
}

test("an unreferenced file can be deleted", async (t) => {
    mockReferences(t);
    assert.equal(await isFileReferenced(FILE_ID), false);
});

// The references the deletion checks used to miss, so a vault document,
// completed obligation, pending invitation, listing appeal or legal source
// could be left pointing at a deleted file.
for (const [model, path] of [
    ["TenancyDocument", "versions.file"],
    ["TenancyAgreement", "obligations.completions.evidenceFile"],
    ["TenancyAgreement", "extraction.sourceFile"],
    ["TenancyInvitation", "documentFile"],
    ["ListingWarning", "appeal.evidenceFiles"],
    ["LegalSource", "documentFile"],
]) {
    test(`a file used in ${model}.${path} is kept`, async (t) => {
        const queried = mockReferences(t, { model, path });
        assert.equal(await isFileReferenced(FILE_ID), true);
        assert.ok(queried.includes(`${model}.${path}`), `${model}.${path} is checked`);
    });
}

test("only a pending invitation holds on to its document", async (t) => {
    const filters = [];
    mockReferences(t);
    t.mock.method(TenancyInvitation, "exists", async (filter) => {
        filters.push(filter);
        return null;
    });
    await isFileReferenced(FILE_ID);
    assert.deepEqual(filters, [{ documentFile: FILE_ID, status: "pending" }]);
});
