import { after } from "next/server.js";

// Runs work once the response has been sent. Inside a Next.js request, after()
// keeps a serverless function alive until the work finishes; outside one
// (tests, scripts) the work simply runs in the background.
export function runAfterResponse(task) {
    const run = () => Promise.resolve().then(task).catch((error) => console.error("Background task failed:", error));
    try {
        after(run);
    } catch {
        void run();
    }
}
