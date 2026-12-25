import { createHash, randomBytes, randomUUID } from "node:crypto";
import { isValidObjectId } from "mongoose";
import { z } from "zod";

import { env } from "../config/env.js";
import { firstZodProblem } from "../http/validationProblems.js";
import User from "../models/User.js";
import { recordAdminAction } from "../services/adminAudit.service.js";
import { MIN_ADMIN_PASSWORD_LENGTH, hashPassword } from "../services/adminAuth.service.js";
import { isEmailConfigured, sendEmail } from "../services/notificationDelivery.service.js";
import { escapeHtml } from "../services/notificationTemplates.js";

// Admins create other admin accounts directly. Admins sign in only at the
// admin portal: Neve creates the account with no password and a one-time
// setup link (48 hours) to choose one.
// Links are emailed when email is configured; otherwise they're returned
// once, for the creating admin to pass on privately.

const SETUP_HOURS = 48;
const STAFF_ROLES = ["admin"];

export const StaffSchema = z
    .object({
        role: z.enum(STAFF_ROLES),
        email: z.string().trim().toLowerCase().email().max(254),
        displayName: z.string().trim().min(2).max(100),
    })
    .strict();

export const hashSetupToken = (token) => createHash("sha256").update(String(token)).digest("hex");

async function emailLink({ to, subject, intro, link, linkLabel, note }) {
    const text = `Hi,\n\n${intro}\n\n${linkLabel}: ${link}\n\n${note}`;
    const html = `<p>Hi,</p><p>${escapeHtml(intro)}</p><p><a href="${escapeHtml(link)}">${escapeHtml(linkLabel)}</a></p><p>${escapeHtml(note)}</p>`;
    await sendEmail({ to, subject, text, html });
}

// POST /api/v1/admin/users/staff  { role, email, displayName }
export async function createStaffAccount(req, res, next) {
    try {
        const parsed = StaffSchema.safeParse(req.body ?? {});
        if (!parsed.success) return res.status(400).json({ success: false, message: firstZodProblem(parsed.error) });
        const { role, email, displayName } = parsed.data;

        const existing = await User.findOne({ email }).select("role isActive deletedAt");
        if (existing && !existing.deletedAt) {
            return res.status(409).json({
                success: false,
                message: `This email already has a Neve ${existing.role.replace("_", " ")} account.`,
            });
        }

        const token = randomBytes(32).toString("base64url");
        const user = await User.create({
            firebaseUid: `neve-admin:${randomUUID()}`,
            email,
            displayName,
            role: "admin",
            passwordHash: null,
            adminSetup: {
                tokenHash: hashSetupToken(token),
                expiresAt: new Date(Date.now() + SETUP_HOURS * 60 * 60 * 1000),
                createdBy: req.neveUser._id,
            },
            verification: { email: { verified: true, verifiedAt: new Date() } },
        });
        const link = `${env.CLIENT_URL.replace(/\/$/, "")}/admin/setup?token=${token}`;
        const instructions = `They choose a password (at least ${MIN_ADMIN_PASSWORD_LENGTH} characters) with this link within ${SETUP_HOURS} hours, then sign in at the admin portal.`;

        let emailed = false;
        if (isEmailConfigured()) {
            try {
                await emailLink({
                    to: email,
                    subject: "You've been made a Neve admin",
                    intro: `${req.neveUser.displayName} created a Neve admin account for you. Choose your password to start.`,
                    link,
                    linkLabel: "Choose your admin password",
                    note: `The link works once and expires in ${SETUP_HOURS} hours.`,
                });
                emailed = true;
            } catch (error) {
                console.error("Staff account email error:", error.message ?? error);
            }
        }

        await recordAdminAction({
            req,
            action: `staff_${role}_created`,
            targetType: "user",
            targetId: user._id,
            details: { role, emailed },
        });

        res.set("Cache-Control", "private, no-store");
        return res.status(201).json({
            success: true,
            message: emailed
                ? `Account created. We emailed ${email} a link to get started.`
                : "Account created. Email isn't set up, so send them the link below privately. It's shown only now.",
            data: {
                user: { _id: user._id, displayName: user.displayName, email: user.email, role: user.role },
                // Only shown when it couldn't be emailed.
                setupLink: emailed ? null : link,
                instructions,
            },
        });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({ success: false, message: "An account with this email already exists." });
        }
        next(error);
    }
}

// POST /api/v1/admin/users/:userId/setup-link
// A new setup link for an admin who hasn't chosen a password yet.
export async function renewAdminSetupLink(req, res, next) {
    try {
        if (!isValidObjectId(req.params.userId)) return res.status(400).json({ success: false, message: "Invalid user ID." });
        const user = await User.findOne({ _id: req.params.userId, role: "admin" }).select("+passwordHash email displayName");
        if (!user) return res.status(404).json({ success: false, message: "Admin not found." });
        if (user.passwordHash) return res.status(409).json({ success: false, message: "This admin has already set a password." });
        const token = randomBytes(32).toString("base64url");
        user.adminSetup = {
            tokenHash: hashSetupToken(token),
            expiresAt: new Date(Date.now() + SETUP_HOURS * 60 * 60 * 1000),
            createdBy: req.neveUser._id,
        };
        await user.save();
        await recordAdminAction({ req, action: "staff_admin_setup_link_renewed", targetType: "user", targetId: user._id });
        res.set("Cache-Control", "private, no-store");
        return res.json({
            success: true,
            data: { setupLink: `${env.CLIENT_URL.replace(/\/$/, "")}/admin/setup?token=${token}` },
        });
    } catch (error) {
        next(error);
    }
}

const SetupSchema = z.object({
    token: z.string().min(20).max(200),
    password: z.string().min(MIN_ADMIN_PASSWORD_LENGTH).max(1024),
});

// POST /api/v1/auth/admin/setup  { token, password }  (no sign-in)
export async function completeAdminSetup(req, res, next) {
    try {
        const parsed = SetupSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({ success: false, message: `Choose a password of at least ${MIN_ADMIN_PASSWORD_LENGTH} characters.` });
        }
        const now = new Date();
        const tokenHash = hashSetupToken(parsed.data.token);
        const passwordHash = await hashPassword(parsed.data.password);
        // One use only: the token is cleared in the same update.
        const user = await User.findOneAndUpdate(
            { role: "admin", isActive: true, "adminSetup.tokenHash": tokenHash, "adminSetup.expiresAt": { $gt: now } },
            { $set: { passwordHash, passwordChangedAt: now }, $unset: { adminSetup: "" } },
            { returnDocument: "after" }
        ).select("email displayName");
        if (!user) {
            return res.status(400).json({ success: false, message: "This setup link is invalid or has expired. Ask another admin for a new one." });
        }
        return res.json({ success: true, message: "Password set. Sign in at the admin portal.", data: { email: user.email } });
    } catch (error) {
        next(error);
    }
}
