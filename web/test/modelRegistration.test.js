// On Vercel every API route is bundled on its own, so a Mongoose model exists
// there only if that route's code imports it. populate() on a missing model
// fails with "Schema hasn't been registered for model ...". Other tests and
// development can miss this, because another file has usually loaded the model.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const MODELS = path.join(SRC, "server", "models");
const modelNameOf = (file) => path.basename(file, ".js");
const isModel = (file) => path.dirname(file) === MODELS;

// Remembers each answer: most routes share most of their files.
function remember(work) {
    const answers = new Map();
    return (key) => {
        if (!answers.has(key)) answers.set(key, work(key));
        return answers.get(key);
    };
}

function filesNamed(name, folder) {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) return filesNamed(name, full);
        return entry.name === name ? [full] : [];
    });
}

const importsOf = remember((file) =>
    [...readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)]
        .map(([, target]) => path.resolve(path.dirname(file), target))
        .filter((target) => existsSync(target))
);

// A file and everything it imports, directly or through other files.
function importedBy(file, seen = new Set()) {
    seen.add(file);
    for (const next of importsOf(file)) if (!seen.has(next)) importedBy(next, seen);
    return seen;
}

// The last part of each reference path in a schema, with the model it points at.
function references(schema) {
    const found = [];
    schema.eachPath((name, type) => {
        const ref = type.options?.ref ?? type.caster?.options?.ref ?? type.embeddedSchemaType?.options?.ref;
        if (typeof ref === "string") found.push([name.split(".").pop(), ref]);
        if (type.schema) found.push(...references(type.schema));
    });
    return found;
}

// The paths a file populates: populate("a b"), populate({ path: "a" }) and nested ones.
const populatedPaths = remember((file) => {
    const calls = readFileSync(file, "utf8").matchAll(/populate\(\s*["'`]([^"'`]+)["'`]|\bpath:\s*["'`]([\w. ]+)["'`]/g);
    return [...calls].flatMap(([, direct, nested]) => (direct ?? nested).split(/\s+/)).map((name) => name.split(".").pop());
});

test("every API route loads the models its own code populates", async () => {
    for (const file of readdirSync(MODELS).filter((name) => name !== "defineModel.js")) {
        await import(pathToFileURL(path.join(MODELS, file)).href);
        assert.ok(mongoose.models[modelNameOf(file)], `${file} should define a model named ${modelNameOf(file)}`);
    }
    const routes = filesNamed("route.js", path.join(SRC, "app", "api"));
    assert.ok(routes.length > 40, `only ${routes.length} routes found`);

    const missing = new Set();
    for (const route of routes) {
        const files = [...importedBy(route)];
        const loaded = new Set(files.filter(isModel).map(modelNameOf));
        const refs = [...loaded].filter((name) => name !== "defineModel").flatMap((name) => references(mongoose.models[name].schema));
        for (const file of files.filter((name) => !isModel(name))) {
            for (const populated of populatedPaths(file)) {
                for (const [name, model] of refs) {
                    if (name === populated && !loaded.has(model)) missing.add(`${path.basename(file)} populates "${name}" without importing ${model}`);
                }
            }
        }
    }
    assert.deepEqual([...missing], []);
});
