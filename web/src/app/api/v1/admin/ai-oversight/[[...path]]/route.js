// /api/v1/admin/ai-oversight/...
import { Router } from "../../../../../../server/http/router.js";
import { copilotQualitySummary, listReportedAnswers, reviewReportedAnswer } from "../../../../../../server/controllers/legalCopilot.controller.js";
import { authenticateUser } from "../../../../../../server/middleware/auth.middleware.js";
import { allowRoles } from "../../../../../../server/middleware/role.middleware.js";
import { apiRoutes } from "../../../../../../server/http/route.js";

const router = Router();

router.use(authenticateUser, allowRoles("admin"));

// Legal Copilot answers people reported, and overall answer quality.
router.get("/copilot/reports", listReportedAnswers);
router.patch("/copilot/reports/:conversationId/:messageId", reviewReportedAnswer);
router.get("/copilot/quality", copilotQualitySummary);

const handler = apiRoutes([{ prefix: "/api/v1/admin/ai-oversight", router }]);

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const HEAD = handler;
