import assert from "node:assert/strict";
import test from "node:test";

import { adminLogout } from "../src/server/controllers/auth.controller.js";
import { createProfile, getMyProfile } from "../src/server/controllers/user.controller.js";
import { allowRoles, isAdminSessionAllowed } from "../src/server/middleware/role.middleware.js";
import User from "../src/server/models/User.js";
import UserSession from "../src/server/models/UserSession.js";
import { authenticateUser } from "../src/server/middleware/auth.middleware.js";
import {
    ADMIN_SIGN_IN_PROVIDER,
    hashPassword,
    isAdminToken,
    readAdminSessionCookie,
    signAdminToken,
    verifyPassword,
} from "../src/server/services/adminAuth.service.js";

function createResponse() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

// What the admin portal sends: the session cookie plus the CSRF header.
function adminCookieHeaders(token, extra = {}) {
    return { cookie: `theme=dark; neve_admin_session=${token}`, "x-neve-admin": "1", origin: process.env.CLIENT_URL ? new URL(process.env.CLIENT_URL).origin : undefined, ...extra };
}

function mockFindOne(t, user) {
    const query = Promise.resolve(user);
    query.select = () => Promise.resolve(user);
    t.mock.method(User, "findOne", () => query);
}

test("admin sessions are only allowed from the admin portal's password sign-in", () => {
    assert.equal(isAdminSessionAllowed("admin", ADMIN_SIGN_IN_PROVIDER), true);
    // Firebase email/password no longer counts for admins.
    for (const provider of ["password", "google.com", "custom", null, undefined]) {
        assert.equal(isAdminSessionAllowed("admin", provider), false);
    }
    for (const role of ["renter", "landlord", "legal_reviewer"]) {
        assert.equal(isAdminSessionAllowed(role, "google.com"), true);
    }
});

test("admin routes refuse an admin signed in with Google", async (t) => {
    mockFindOne(t, { role: "admin", isActive: true });
    const res = createResponse();
    let nextCalled = false;
    await allowRoles("admin")({ user: { uid: "u1", signInProvider: "google.com" } }, res, () => {
        nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "ADMIN_PASSWORD_SIGN_IN_REQUIRED");
});

test("admin routes accept an admin signed in with a password", async (t) => {
    const admin = { role: "admin", isActive: true };
    mockFindOne(t, admin);
    const req = { user: { uid: "u1", signInProvider: ADMIN_SIGN_IN_PROVIDER } };
    let nextCalled = false;
    await allowRoles("admin")(req, createResponse(), () => {
        nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.neveUser, admin);
});

test("the profile endpoint refuses an admin's Google session", async (t) => {
    mockFindOne(t, { role: "admin", isActive: true });
    const res = createResponse();
    await getMyProfile({ user: { uid: "u1", signInProvider: "google.com" } }, res, (error) => {
        throw error;
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "ADMIN_PASSWORD_SIGN_IN_REQUIRED");
});

test("renters keep using Google sign-in", async (t) => {
    mockFindOne(t, { role: "renter", isActive: true });
    const res = createResponse();
    await getMyProfile({ user: { uid: "u1", signInProvider: "google.com" } }, res, (error) => {
        throw error;
    });
    assert.equal(res.statusCode, 200);
});

test("admin passwords are stored as salted scrypt hashes", async () => {
    const first = await hashPassword("correct horse battery");
    const second = await hashPassword("correct horse battery");
    assert.match(first, /^scrypt\$32768\$8\$1\$/);
    assert.notEqual(first, second, "each hash gets its own salt");
    assert.equal(first.includes("correct horse battery"), false);
    assert.equal(await verifyPassword("correct horse battery", first), true);
    assert.equal(await verifyPassword("correct horse batterY", first), false);
    assert.equal(await verifyPassword("anything", null), false);
});

test("an admin JWT authenticates an active admin", async (t) => {
    const admin = { _id: "64b000000000000000000001", firebaseUid: "neve-admin:x", email: "a@neve.test", role: "admin", isActive: true };
    t.mock.method(User, "findById", () => ({ select: () => Promise.resolve(admin) }));
    const token = signAdminToken(admin);
    assert.equal(isAdminToken(token), true);

    const req = { headers: adminCookieHeaders(token) };
    let nextCalled = false;
    await authenticateUser(req, createResponse(), () => {
        nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.user.uid, "neve-admin:x");
    assert.equal(req.user.signInProvider, ADMIN_SIGN_IN_PROVIDER);
});

test("an admin JWT is refused after deactivation, a password change, or tampering", async (t) => {
    const admin = { _id: "64b000000000000000000001", firebaseUid: "neve-admin:x", email: "a@neve.test", role: "admin", isActive: true };
    const token = signAdminToken(admin);
    const cases = [
        [token, { ...admin, isActive: false }],
        [token, { ...admin, passwordChangedAt: new Date(Date.now() + 60_000) }],
        [token, { ...admin, role: "renter" }],
        [token.slice(0, -2) + (token.endsWith("AA") ? "BB" : "AA"), admin],
    ];
    for (const [bearer, user] of cases) {
        t.mock.method(User, "findById", () => ({ select: () => Promise.resolve(user) }));
        const res = createResponse();
        let nextCalled = false;
        await authenticateUser({ headers: adminCookieHeaders(bearer) }, res, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, false);
        assert.equal(res.statusCode, 401);
        t.mock.restoreAll();
    }
});

test("a database failure while checking an admin doesn't sign them out", async (t) => {
    t.mock.method(User, "findById", () => ({ select: () => Promise.reject(new Error("Database unavailable.")) }));
    const token = signAdminToken({ _id: "64b000000000000000000001", email: "a@neve.test" });
    const res = createResponse();
    let failure = null;
    await authenticateUser({ headers: adminCookieHeaders(token) }, res, (error) => {
        failure = error;
    });
    // The app signs an admin out on a 401, so this has to stay a server error.
    assert.equal(failure.message, "Database unavailable.");
    assert.equal(res.body, null);
});

test("signing out ends the admin's session on the server, not only in the browser", async (t) => {
    const admin = { _id: "64b000000000000000000001", email: "a@neve.test" };
    const updates = [];
    t.mock.method(UserSession, "updateOne", async (filter, update) => updates.push([filter, update]));
    const revoked = [];
    t.mock.method(User, "updateOne", async (filter, update) => revoked.push([filter._id, update.$push["security.revokedAuthTimes"].$each]));
    const token = signAdminToken(admin);
    const { iat } = JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
    const signOut = async (headers) => {
        const res = Object.assign(createResponse(), { cleared: null, clearCookie(name) { this.cleared = name; } });
        await adminLogout({ headers }, res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.cleared, "neve_admin_session");
    };

    await signOut(adminCookieHeaders(token));
    assert.deepEqual(revoked, [[admin._id, [iat]]]);
    assert.deepEqual(updates[0][0], { user: admin._id, authTime: iat });
    assert.ok(updates[0][1].$set.revokedAt instanceof Date);

    // Another site, an unknown token or no cookie only clears the cookie.
    await signOut(adminCookieHeaders(token, { "x-neve-admin": undefined }));
    await signOut(adminCookieHeaders("not-a-token"));
    await signOut({});
    assert.equal(revoked.length, 1);
});

test("a signed-out session can't read the profile through profile creation", async (t) => {
    mockFindOne(t, { firebaseUid: "fb1", role: "renter", email: "r@neve.test", security: { revokedAuthTimes: [1700000000] } });
    const res = createResponse();
    await createProfile({ user: { uid: "fb1", authTime: 1700000000 }, body: {} }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.code, "SESSION_REVOKED");
    assert.equal(res.body.user, undefined);
});

test("an admin cookie without the CSRF header, or from another origin, is refused", async (t) => {
    const admin = { _id: "64b000000000000000000001", firebaseUid: "neve-admin:x", email: "a@neve.test", role: "admin", isActive: true };
    const lookup = t.mock.method(User, "findById", () => ({ select: () => Promise.resolve(admin) }));
    const token = signAdminToken(admin);
    for (const headers of [
        adminCookieHeaders(token, { "x-neve-admin": undefined }),
        adminCookieHeaders(token, { "x-neve-admin": "0" }),
        adminCookieHeaders(token, { origin: "https://evil.example" }),
    ]) {
        const res = createResponse();
        let nextCalled = false;
        await authenticateUser({ headers }, res, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, false);
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.code, "CSRF_CHECK_FAILED");
    }
    assert.equal(lookup.mock.callCount(), 0);
});

test("an admin JWT sent as a Bearer header is refused", async (t) => {
    const admin = { _id: "64b000000000000000000001", firebaseUid: "neve-admin:x", email: "a@neve.test", role: "admin", isActive: true };
    t.mock.method(User, "findById", () => ({ select: () => Promise.resolve(admin) }));
    const res = createResponse();
    let nextCalled = false;
    await authenticateUser({ headers: { authorization: `Bearer ${signAdminToken(admin)}` } }, res, () => {
        nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
});

test("the session cookie is read from among other cookies", () => {
    assert.equal(readAdminSessionCookie({ headers: { cookie: "a=1; neve_admin_session=abc.def; b=2" } }), "abc.def");
    assert.equal(readAdminSessionCookie({ headers: { cookie: "neve_admin_session_old=x" } }), null);
    assert.equal(readAdminSessionCookie({ headers: {} }), null);
});
