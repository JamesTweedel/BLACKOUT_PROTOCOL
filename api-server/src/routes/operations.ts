import { Router, type IRouter } from "express";
import { GetOperationConfigResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/operations/config", (_req, res) => {
  const config = GetOperationConfigResponse.parse({
    minimumPlayers: 2,
    maximumPlayers: 4,
    roomCodeLength: 6,
    roles: [
      {
        id: "hacker",
        name: "Hacker",
        specialty: "Network intelligence",
        capability: "Trace compromised systems and expose hostile network activity.",
      },
      {
        id: "engineer",
        name: "Engineer",
        specialty: "Grid operations",
        capability: "Read the electrical grid and reroute power through safe circuits.",
      },
      {
        id: "strategist",
        name: "Strategist",
        specialty: "City response",
        capability: "Review emergency priorities, objectives, and response resources.",
      },
      {
        id: "technician",
        name: "Technician",
        specialty: "Field repairs",
        capability: "Inspect damaged substations and coordinate critical repairs.",
      },
    ],
  });

  res.json(config);
});

export default router;
