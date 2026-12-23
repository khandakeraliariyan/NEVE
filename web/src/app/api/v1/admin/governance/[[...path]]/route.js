// /api/v1/admin/governance/...
import { Router } from "../../../../../../server/http/router.js";
import { downloadGovernanceReport, getGovernanceReport } from "../../../../../../server/controllers/governance.controller.js";
import { authenticateUser } from "../../../../../../server/middleware/auth.middleware.js";
import { allowRoles } from "../../../../../../server/middleware/role.middleware.js";
import { apiRoutes } from "../../../../../../server/http/route.js";

const router = Router();

router.use(authenticateUser, allowRoles("admin"));

// GovernanceIQ: controls over AI, legal sources and data, and the PDF report.
router.get("/report", downloadGovernanceReport);
router.get("/", getGovernanceReport);

const handler = apiRoutes([{ prefix: "/api/v1/admin/governance", router }]);

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const HEAD = handler;
