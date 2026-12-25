import assert from "node:assert/strict";
import test from "node:test";

import { navGroupOf, workspaceNav } from "../src/nav.js";

const groupFor = (role, pathname) => navGroupOf(workspaceNav(role), pathname);

test("every sidebar link opens the group it is listed in", () => {
    for (const role of ["renter", "landlord", "admin"]) {
        const groups = workspaceNav(role);
        assert.equal(new Set(groups.map((group) => group.title)).size, groups.length, `${role}: two groups share a title`);
        for (const { title, items } of groups) {
            for (const { to } of items) assert.equal(groupFor(role, to), title, `${role}: ${to}`);
        }
    }
});

test("a page without its own link opens the closest group", () => {
    for (const role of ["renter", "landlord"]) {
        for (const page of ["", "/clauses", "/risks", "/evidence"]) assert.equal(groupFor(role, `/agreements/6b2edada624586e3e5fcc754${page}`), "ContractMind");
    }
    assert.equal(groupFor("landlord", "/listings/6b2edada624586e3e5fcc754/edit"), "Portfolio & assets");
    assert.equal(groupFor("landlord", "/listings/viewings"), "Tenants & engagement");
    assert.equal(groupFor("admin", "/admin/ai-usage"), "System governance");
    assert.equal(groupFor("renter", "/listings"), null);
    assert.equal(groupFor("renter", "/agreements-old"), null);
});
