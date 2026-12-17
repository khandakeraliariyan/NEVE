// /api/v1/geocode

import { Router } from "../../../../../server/http/router.js";
import { authenticateUser } from "../../../../../server/middleware/auth.middleware.js";
import { allowRoles } from "../../../../../server/middleware/role.middleware.js";
import { createLimiter } from "../../../../../server/middleware/rateLimit.middleware.js";
import { getGeocode } from "../../../../../server/controllers/geocode.controller.js";
import { apiRoutes } from "../../../../../server/http/route.js";

const geocodeLimiter = createLimiter("geocode", 60);

const router = Router();

router.get("/", authenticateUser, allowRoles("landlord", "renter"), geocodeLimiter, getGeocode);

const handler = apiRoutes([{ prefix: "/api/v1/geocode", router }]);

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const GET = handler;
export const HEAD = handler;
