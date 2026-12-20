// Due dates are calendar days in Bangladesh (UTC+6, no daylight saving), used
// by the pages and the API alike. A date picked in a form is stored as midnight
// UTC, 6 am in Dhaka, so comparing it with the current time would call an
// obligation overdue on the morning of the day it's due.

const DAY_MS = 24 * 60 * 60 * 1000;
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

const dhakaDay = (value) => Math.floor((new Date(value).getTime() + DHAKA_OFFSET_MS) / DAY_MS);

// Calendar days from today until the due day: 0 on the day, negative once it has passed.
export function daysUntilDue(dueAt, now = Date.now()) {
    return dhakaDay(dueAt) - dhakaDay(now);
}

// The moment today began in Dhaka. Anything due before it is overdue.
export function startOfDueDay(now = Date.now()) {
    return new Date(dhakaDay(now) * DAY_MS - DHAKA_OFFSET_MS);
}

// "today", "tomorrow", "in 3 days", "yesterday" or "5 days ago".
export function relativeDueDay(dueAt, now = Date.now()) {
    const days = daysUntilDue(dueAt, now);
    if (days === 0) return "today";
    if (days === 1) return "tomorrow";
    if (days === -1) return "yesterday";
    return days > 0 ? `in ${days} days` : `${-days} days ago`;
}
