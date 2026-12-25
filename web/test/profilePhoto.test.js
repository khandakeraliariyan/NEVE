import assert from "node:assert/strict";
import test, { afterEach, mock } from "node:test";

import User from "../src/server/models/User.js";
import UploadedFile from "../src/server/models/UploadedFile.js";
import {
    getProfilePhoto,
    removeMyProfilePhoto,
    setMyProfilePhoto,
} from "../src/server/controllers/profilePhoto.controller.js";
import { uploadedPhotoUrl, visiblePhotoUrl } from "../src/server/services/profile.service.js";

afterEach(() => mock.restoreAll());

function makeRes() {
    return {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
    };
}

const req = (body) => ({ user: { uid: "f1", signInProvider: "password" }, body });

test("sets a confirmed profile_photo upload as the photo", async () => {
    const user = { _id: "507f1f77bcf86cd799439011", role: "renter", isActive: true, save: mock.fn(async () => {}) };
    mock.method(User, "findOne", async () => user);
    let query;
    mock.method(UploadedFile, "findOne", (q) => { query = q; return { select: async () => ({ _id: "file1" }) }; });

    const res = makeRes();
    await setMyProfilePhoto(req({ fileId: "507f1f77bcf86cd799439012" }), res, (e) => { throw e; });

    assert.equal(res.statusCode, 200);
    assert.equal(query.purpose, "profile_photo");
    assert.equal(query.uploadedBy, user._id);
    assert.equal(user.profilePhoto, "file1");
    assert.equal(user.photoURL, uploadedPhotoUrl(user._id));
});

test("rejects a file that isn't the user's confirmed photo upload", async () => {
    mock.method(User, "findOne", async () => ({ _id: "u1", role: "renter", isActive: true }));
    mock.method(UploadedFile, "findOne", () => ({ select: async () => null }));
    const res = makeRes();
    await setMyProfilePhoto(req({ fileId: "507f1f77bcf86cd799439012" }), res, (e) => { throw e; });
    assert.equal(res.statusCode, 404);
});

test("rejects an invalid file ID", async () => {
    mock.method(User, "findOne", async () => ({ _id: "u1", role: "renter", isActive: true }));
    const res = makeRes();
    await setMyProfilePhoto(req({ fileId: "nope" }), res, (e) => { throw e; });
    assert.equal(res.statusCode, 400);
});

test("removes the photo", async () => {
    const user = { _id: "u1", role: "renter", isActive: true, profilePhoto: "f", photoURL: "x", save: mock.fn(async () => {}) };
    mock.method(User, "findOne", async () => user);
    const res = makeRes();
    await removeMyProfilePhoto(req({}), res, (e) => { throw e; });
    assert.equal(user.profilePhoto, null);
    assert.equal(user.photoURL, null);
});


test("a hidden photo is hidden everywhere, also at its own address", async () => {
    const _id = "507f1f77bcf86cd799439011";
    // The address stored with an older upload may no longer be the right one.
    const uploaded = { _id, photoSource: "upload", photoURL: "http://localhost:5000/old/address" };
    assert.equal(visiblePhotoUrl(uploaded), uploadedPhotoUrl(_id));
    assert.equal(visiblePhotoUrl({ _id, photoSource: "google", photoURL: "https://lh3.googleusercontent.com/a" }), "https://lh3.googleusercontent.com/a");
    assert.equal(visiblePhotoUrl({ _id }), null);
    assert.equal(visiblePhotoUrl({ ...uploaded, privacy: { showPhoto: false } }), null);

    const open = async (privacy) => {
        const user = { profilePhoto: { purpose: "profile_photo", status: "uploading", storageKey: "k" }, privacy };
        mock.method(User, "findOne", () => ({ select: () => ({ populate: async () => user }) }));
        const res = makeRes();
        await getProfilePhoto({ params: { userId: _id } }, res, (e) => { throw e; });
        return res.statusCode;
    };
    assert.equal(await open({ showPhoto: false }), 404);
    // Nor can a photo be opened before its upload is confirmed.
    assert.equal(await open({}), 404);
});
