import { z } from "zod";
import User from "../models/User.js";
import { checkPasswordChange } from "../services/securityAlerts.service.js";
import {
    clearAdminSessionCookie,
    passesAdminCsrfCheck,
    readAdminSessionCookie,
    setAdminSessionCookie,
    signAdminToken,
    verifyAdminToken,
    verifyAgainstDummy,
    verifyPassword,
} from "../services/adminAuth.service.js";
import { endSession } from "../services/sessions.service.js";

export function getCurrentUser(req, res) {
    return res.status(200).json({
        success: true,
        message: "Authenticated successfully",
        user: req.user,
    });
}

// POST /api/v1/auth/password-changed
// The app calls this right after the user changes their password, so the
// security email goes out at once. The change is confirmed with Firebase,
// so calling it without a real change does nothing.
export async function reportPasswordChanged(req, res, next) {
    try {
        const user = await User.findOne({ firebaseUid: req.user.uid }).select("_id firebaseUid");
        if (!user || req.user.signInProvider === "neve-admin-password") {
            return res.status(404).json({ success: false, message: "Neve profile not found." });
        }
        const alerted = await checkPasswordChange(user);
        return res.json({ success: true, alerted });
    } catch (error) {
        next(error);
    }
}

const adminLoginSchema = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(1024),
});

const INVALID_CREDENTIALS = {
    success: false,
    message: "Incorrect email or password.",
};

// POST /api/v1/auth/admin/login  { email, password } -> { token, user }
export async function adminLogin(req, res, next) {
    try {
        const parsed = adminLoginSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Enter your admin email and password.",
            });
        }
        const { email, password } = parsed.data;

        const user = await User.findOne({ email, role: "admin" }).select("+passwordHash");

        // Same answer and timing for an unknown email, a non-admin, an admin
        // without a password, and a wrong password.
        const passwordOk = user?.passwordHash
            ? await verifyPassword(password, user.passwordHash)
            : await verifyAgainstDummy(password);
        if (!passwordOk) {
            return res.status(401).json(INVALID_CREDENTIALS);
        }

        if (!user.isActive) {
            return res.status(403).json({
                success: false,
                message: "Your account is inactive",
            });
        }

        // The token goes only into an httpOnly cookie, never the response body.
        const expiresAt = setAdminSessionCookie(res, signAdminToken(user));
        const profile = user.toObject();
        delete profile.passwordHash;

        return res.status(200).json({
            success: true,
            expiresAt,
            user: profile,
        });
    } catch (error) {
        next(error);
    }
}

async function endAdminSession(token) {
    let claims;
    try {
        claims = verifyAdminToken(token);
    } catch {
        return; // Expired or not ours: there is no session to end.
    }
    await endSession(claims.sub, claims.iat);
}

// POST /api/v1/auth/admin/logout
// Page scripts can't remove an httpOnly cookie, so signing out goes through
// here. The session also ends on the server, so a copied cookie stops working.
export async function adminLogout(req, res) {
    clearAdminSessionCookie(res);
    const token = readAdminSessionCookie(req);
    if (token && passesAdminCsrfCheck(req)) {
        await endAdminSession(token).catch((error) => console.error("Admin sign-out error:", error));
    }
    return res.status(200).json({ success: true });
}
