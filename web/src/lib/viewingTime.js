// Helpers for showing and saving viewing times.

const DAY_MS = 24 * 60 * 60 * 1000;
const VIEWING_LENGTH_MS = 60 * 60 * 1000;

// "today", "tomorrow", "in 3 days", "yesterday" or "5 days ago", in calendar days.
export function relativeDay(value, now = Date.now()) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const target = new Date(value);
    target.setHours(0, 0, 0, 0);
    const days = Math.round((target - start) / DAY_MS);
    if (days === 0) return "today";
    if (days === 1) return "tomorrow";
    if (days === -1) return "yesterday";
    return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export function isPast(value, now = Date.now()) {
    return new Date(value).getTime() < now;
}

function icsTime(ms) {
    return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsText(value = "") {
    return String(value).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

// Downloads a one-hour calendar event for a viewing, for any calendar app.
export function downloadViewingEvent(viewing, { withWhom } = {}) {
    const start = new Date(viewing.requestedDate).getTime();
    const property = viewing.property ?? {};
    const where = [property.address?.area, property.address?.city].filter(Boolean).join(", ");
    const url = property._id ? `${window.location.origin}/properties/${property._id}` : window.location.origin;
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Neve//Viewing//EN",
        "BEGIN:VEVENT",
        `UID:viewing-${viewing._id}@neve`,
        `DTSTAMP:${icsTime(Date.now())}`,
        `DTSTART:${icsTime(start)}`,
        `DTEND:${icsTime(start + VIEWING_LENGTH_MS)}`,
        `SUMMARY:${icsText(`Viewing: ${property.title ?? "Neve listing"}`)}`,
        `LOCATION:${icsText(where)}`,
        `DESCRIPTION:${icsText([withWhom && `With ${withWhom}.`, url].filter(Boolean).join(" "))}`,
        `URL:${url}`,
        "END:VEVENT",
        "END:VCALENDAR",
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "neve-viewing.ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
