import { buildGovernanceReport, loadGovernanceInputs } from "../services/governanceIQ.service.js";
import { renderGovernanceReportPdf } from "../services/reportPdf.service.js";

const noStore = (res) => res.set("Cache-Control", "private, no-store");

// ?days=: the period for controls that look back (AI calls, Copilot answers,
// access log), 7 to 365 days, 30 by default.
export function governancePeriod(query = {}) {
    const days = Number.parseInt(query.days, 10);
    return Number.isFinite(days) ? Math.min(365, Math.max(7, days)) : 30;
}

// GET /api/v1/admin/governance?days=30
// GovernanceIQ: controls over AI, legal sources and data, with evidence and alerts.
export async function getGovernanceReport(req, res, next) {
    try {
        const now = new Date();
        const report = buildGovernanceReport(await loadGovernanceInputs({ now, days: governancePeriod(req.query) }), { now });
        noStore(res);
        return res.json({ success: true, data: report });
    } catch (error) {
        next(error);
    }
}

// GET /api/v1/admin/governance/report?days=30
// The same report as a PDF.
export async function downloadGovernanceReport(req, res, next) {
    try {
        const now = new Date();
        const report = buildGovernanceReport(await loadGovernanceInputs({ now, days: governancePeriod(req.query) }), { now });
        const pdf = renderGovernanceReportPdf(report);
        noStore(res);
        res.set("Content-Type", "application/pdf");
        res.set("Content-Disposition", `attachment; filename="neve-governance-report-${now.toISOString().slice(0, 10)}.pdf"`);
        res.set("Content-Length", String(pdf.length));
        return res.end(pdf);
    } catch (error) {
        next(error);
    }
}
