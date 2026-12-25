import { createChainedLogEntries, createChainedLogEntry } from "./logChain.service.js";
import SensitiveAccessLog from "../models/SensitiveAccessLog.js";

function accessEvent({
    actor,
    action,
    resourceType,
    resourceId,
    agreement = null,
    outcome = "allowed",
    details = {},
    ipAddress = null,
}) {
    if (!actor) {
        throw new Error("Sensitive access event requires an authenticated actor.");
    }

    return { actor, action, resourceType, resourceId, agreement, outcome, details, ipAddress };
}

export async function recordSensitiveAccess(event) {
    return createChainedLogEntry(SensitiveAccessLog, accessEvent(event));
}

// For lists: one entry for every record shown, written together.
export async function recordSensitiveAccessToEach(events) {
    return createChainedLogEntries(SensitiveAccessLog, events.map(accessEvent));
}
