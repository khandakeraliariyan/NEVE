// /api/v1/admin/ai-evaluations/...
import { Router } from "../../../../../../server/http/router.js";
import {
    createAIEvaluationRun,
    getAIEvaluationRun,
    listAIEvaluationRuns,
} from "../../../../../../server/controllers/aiEvaluation.controller.js";
import { authenticateUser } from "../../../../../../server/middleware/auth.middleware.js";
import { allowRoles } from "../../../../../../server/middleware/role.middleware.js";
import { apiRoutes } from "../../../../../../server/http/route.js";

const router = Router();

router.use(authenticateUser, allowRoles("admin"));

router.post("/runs", createAIEvaluationRun);
router.get("/runs", listAIEvaluationRuns);
router.get("/runs/:runId", getAIEvaluationRun);

const handler = apiRoutes([{ prefix: "/api/v1/admin/ai-evaluations", router }]);

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const HEAD = handler;
