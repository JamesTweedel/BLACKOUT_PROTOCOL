import { Router, type IRouter } from "express";
import { getOperationConfig, getOperationStatus } from "../lib/operations";

const router: IRouter = Router();

const sendConfig = (_req: unknown, res: { json: (body: unknown) => void }) => {
  res.json(getOperationConfig());
};

// The client requests /api/operation/config. Keep the older plural path as
// an alias so existing deployments do not break.
router.get("/operation/config", sendConfig);
router.get("/operations/config", sendConfig);

// Exposes active room / simulation timer counts for health checks and smoke
// tests. It contains no player or session data.
router.get("/operation/status", (_req, res) => {
  res.json(getOperationStatus());
});

export default router;
