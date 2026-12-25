import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";

test("no model asks for two indexes on the same key", async () => {
    // MongoDB keeps the first and refuses the second, without stopping the app.
    // That is how the index that deletes old error records went missing.
    const folder = new URL("../src/server/models/", import.meta.url);
    let models = 0;
    for (const file of await readdir(folder)) {
        const { default: Model } = await import(new URL(file, folder));
        if (!Model?.schema) continue;
        models += 1;
        const seen = new Set();
        for (const [key, options] of Model.schema.indexes()) {
            const id = JSON.stringify([key, options.partialFilterExpression ?? null]);
            assert.ok(!seen.has(id), `${Model.modelName} has two indexes on ${JSON.stringify(key)}`);
            seen.add(id);
        }
    }
    assert.ok(models > 40);
});

test("error records are deleted 90 days after they were last seen", async () => {
    const { default: SystemError } = await import("../src/server/models/SystemError.js");
    const [key] = SystemError.schema.indexes().find(([, options]) => options.expireAfterSeconds === 90 * 24 * 60 * 60);
    // Databases made earlier already have a plain { lastSeenAt: 1 } index.
    assert.deepEqual(key, { lastSeenAt: -1 });
});
