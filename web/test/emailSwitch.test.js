// The "Email notifications" switch in Platform settings must stop email at
// once, in every API route, even when a route's settings copy is stale.
import assert from "node:assert/strict";
import test from "node:test";

import { enqueueNotificationDelivery, processDeliveryJob, processDueDeliveries } from "../src/server/services/notificationDelivery.service.js";
import { clearSettingsCache, getSettings, settingsSnapshot } from "../src/server/services/platformSettings.service.js";

const user = { _id: "u1", email: "renter@example.com", displayName: "Rina", isActive: true, notificationPreferences: {} };
const notification = { _id: "n1", recipient: "u1", type: "legal_source_submitted", title: "T", message: "M" };
const off = async () => ({ integrations: { emailEnabled: false } });

test("no email is queued once the switch is off, even if the snapshot says on", async () => {
    const inserted = [];
    const result = await enqueueNotificationDelivery(notification, {
        UserModel: { findById: () => ({ select: () => ({ lean: async () => user }) }) },
        channels: { email: true }, // a stale snapshot that still says email is on
        getSettings: off,
        getTemplateOverrides: async () => ({}),
        DeliveryModel: { insertMany: async (jobs) => { inserted.push(...jobs); return jobs; } },
        NotificationModel: { updateOne: async () => {} },
    });
    assert.equal(result.channels.email, false);
    assert.equal(inserted.length, 0);
});

test("queued emails wait while the switch is off", async () => {
    let claimed = false;
    const DeliveryModel = { findOneAndUpdate: async () => { claimed = true; return null; } };
    const counts = await processDueDeliveries({ limit: 5 }, { DeliveryModel, getSettings: off });
    assert.equal(counts.held, true);
    assert.equal(await processDeliveryJob("j1", { DeliveryModel, getSettings: off }), null);
    assert.equal(claimed, false);
});

test("every copy of the settings module shares one cache", async () => {
    clearSettingsCache();
    await getSettings({ Model: { findById: () => ({ lean: async () => ({ integrations: { emailEnabled: false } }) }) } });
    // Another route's copy of the module reads the same globalThis cache.
    const fresh = await import(`../src/server/services/platformSettings.service.js?copy=${Date.now()}`);
    assert.equal(fresh.settingsSnapshot().integrations.emailEnabled, false);
    clearSettingsCache();
    assert.equal(fresh.settingsSnapshot().integrations.emailEnabled, true);
    assert.equal(settingsSnapshot().integrations.emailEnabled, true);
});
