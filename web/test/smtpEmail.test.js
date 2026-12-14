// Email through an SMTP server such as Gmail (EMAIL_PROVIDER=smtp).
import assert from "node:assert/strict";
import test from "node:test";

import { env } from "../src/server/config/env.js";
import {
    DeliveryError,
    emailFromAddress,
    isEmailConfigured,
    sendEmail,
    smtpDeliveryError,
} from "../src/server/services/notificationDelivery.service.js";

const KEYS = ["EMAIL_PROVIDER", "EMAIL_API_KEY", "EMAIL_FROM", "EMAIL_FROM_NAME", "SMTP_USER", "SMTP_PASSWORD"];

// Runs fn with these env values, then puts the originals back.
async function withEnv(values, fn) {
    const saved = Object.fromEntries(KEYS.map((key) => [key, env[key]]));
    Object.assign(env, { EMAIL_API_KEY: undefined, EMAIL_FROM: undefined, ...values });
    try {
        return await fn();
    } finally {
        Object.assign(env, saved);
    }
}

const gmail = { EMAIL_PROVIDER: "smtp", EMAIL_FROM_NAME: "Neve", SMTP_USER: "neve.app@gmail.com", SMTP_PASSWORD: "abcdefghijklmnop" };

test("smtp needs a user and password, not an API key", async () => {
    await withEnv(gmail, () => assert.equal(isEmailConfigured(), true));
    await withEnv({ ...gmail, SMTP_PASSWORD: undefined }, () => assert.equal(isEmailConfigured(), false));
    await withEnv({ ...gmail, SMTP_USER: undefined }, () => assert.equal(isEmailConfigured(), false));
});

test("smtp sends from the account address unless EMAIL_FROM is set", async () => {
    await withEnv(gmail, () => assert.equal(emailFromAddress(), "neve.app@gmail.com"));
    await withEnv({ ...gmail, EMAIL_FROM: "alias@example.com" }, () => assert.equal(emailFromAddress(), "alias@example.com"));
    await withEnv({ EMAIL_PROVIDER: "resend", EMAIL_FROM: undefined }, () => assert.equal(emailFromAddress(), undefined));
});

test("sendEmail hands the message to the SMTP transport", async () => {
    const sent = [];
    const transport = { sendMail: async (message) => sent.push(message) };
    await withEnv(gmail, () =>
        sendEmail(
            { to: "renter@example.com", subject: "Hello", text: "Body", html: "<p>Body</p>", headers: { "List-Unsubscribe": "<https://x>" } },
            { smtpTransport: transport }
        )
    );
    assert.deepEqual(sent, [
        {
            from: { name: "Neve", address: "neve.app@gmail.com" },
            to: "renter@example.com",
            subject: "Hello",
            text: "Body",
            html: "<p>Body</p>",
            headers: { "List-Unsubscribe": "<https://x>" },
        },
    ]);
});

test("a rejected login or a 5xx reply is permanent; 4xx and network errors are retried", () => {
    const login = smtpDeliveryError(Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535 }));
    assert.ok(login instanceof DeliveryError);
    assert.equal(login.permanent, true);
    assert.match(login.message, /app password/);
    assert.equal(smtpDeliveryError({ responseCode: 550 }).permanent, true);
    assert.equal(smtpDeliveryError({ responseCode: 421 }).permanent, false);
    assert.equal(smtpDeliveryError({ code: "ETIMEDOUT" }).permanent, false);
});

test("sendEmail turns a transport failure into a DeliveryError", async () => {
    const transport = { sendMail: async () => { throw Object.assign(new Error("Too many"), { responseCode: 421 }); } };
    await withEnv(gmail, () =>
        assert.rejects(sendEmail({ to: "a@example.com", subject: "s", text: "t" }, { smtpTransport: transport }), (error) => error instanceof DeliveryError && !error.permanent)
    );
});
