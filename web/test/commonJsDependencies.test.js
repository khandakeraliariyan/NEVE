import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

// Vercel's runtime refuses require() of ES modules, which newer Node versions
// allow. Firebase Admin loads jose through jwks-rsa with require(), so
// package.json pins a jose version that has a CommonJS build.
test("firebase-admin loads where require() of ES modules isn't supported", () => {
    const result = spawnSync(
        process.execPath,
        ["--no-experimental-require-module", "-e", 'require("firebase-admin/app"); require("firebase-admin/auth");'],
        { encoding: "utf8" }
    );
    assert.equal(result.status, 0, result.stderr);
});
