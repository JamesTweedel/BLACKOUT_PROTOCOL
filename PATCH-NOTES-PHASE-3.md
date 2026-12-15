# BLACKOUT PROTOCOL — Phase 3 Patch Notes

## 1. Backend reconciliation (one authoritative engine)

- The older grid-based mission implementation in `api-server/src/lib/operations.ts`
  was removed. That file now re-exports the root `operations.ts`.
- `api-server/src/index.ts` now creates a Socket.IO server and calls the shared
  `registerOperationHandlers(io)`.
- `api-server/src/routes/operations.ts` serves the shared `getOperationConfig()`
  at both `/api/operation/config` (the path the client requests) and the older
  `/api/operations/config` alias. `/api/healthz` remains.
- Removed the obsolete `crisis_action` handler and legacy grid-era no-op events
  from the root `operations.ts`, plus the old grid fields from `MissionSnapshot`.
- `api-server` dependencies were made self-contained (removed the unused
  `@workspace/api-zod` and `catalog:` references).
- `vite.config.ts` now runs on port 3000 and proxies `/api` and `/socket.io` to
  `http://127.0.0.1:3001` (override with `VITE_API_TARGET`).

## 2. Client fixes and scenario selection

- Fixed broken references in `src/App.tsx` (`getHealthCheckQueryKey`,
  `getGetOperationConfigQueryKey`, `OperationRole`, duplicate imports, stale
  `MissionSnapshot` typing) that prevented the client from compiling cleanly.
- `src/mission-types.ts` now shares `RoleId`, `ScenarioId`, and
  `SimulationState` types from `simulation-engine.ts`.
- The lobby now shows the exercise scenarios from the server config. The unit
  lead selects the scenario; `start_operation` passes `scenarioId` through.

## 3. Consequence gate

- `ASSIGN_AND_DISPATCH_UNIT` is rejected while telemetry spoofing is active.
  The Incident Commander must wait for the Cybersecurity Analyst to
  authenticate telemetry (quarantine `edge-relay-02`) before tasking field
  units.

## 4. Exercise evaluation and after-action report

- Every `sim_command` is recorded in `mission.evaluation.actions`, including
  rejected and out-of-role attempts.
- Milestones record when telemetry was authenticated, critical load was
  energized, water was released, comms were restored, and evacuees were
  reconciled.
- `finalizeMission()` runs when all objectives are met or when the 20-minute
  response window expires. It generates `mission.aar`:
  - seven evaluation areas: decision-making, communications, procedures,
    leadership, technical skills, safety, teamwork;
  - overall score and rating;
  - individual responder reports;
  - chronological action/milestone timeline;
  - critical decision review;
  - errors, blocked safety events, missed opportunities;
  - corrective actions (improvement plan).
- Mission score is now `overallScore * 10` (0–1000) instead of the old
  risk-based formula.
- The mission screen renders the report when `mission.phase === "complete"`.
- The report is labelled as an AAR-style review built from recorded actions,
  not a certified HSEEP AAR.

## Verification performed

- `npm run build` (Vite) passed.
- `npm run build:server` (esbuild bundle of `api-server/src/index.ts`, which now
  bundles the root engine and handlers) passed.
- `scripts/smoke-multiplayer.mjs` passed against the rebuilt server: two
  socket clients, role authority denial, safety and procedural interlock
  rejections, full Gulf Coast mission completion, synchronized clock/revision,
  completion and identical AAR on both clients.
- The browser preview was opened: main menu, solo lobby (scenario selector),
  engineer workstation start, and the rendered after-action report were
  observed with no console errors.

## Not verified / not yet built

- Desktop Electron packaging was not run.
- Scenario-specific starting conditions were not re-tested end-to-end for
  `substation_intrusion` and `chemical_spill_blackout`.
- Timeout-path AAR (`outcome: "incomplete"`) was not exercised by an automated
  test.
- Instructor/controller injects, photo-realistic art/audio, real GIS maps,
  historical playback, and HSEEP-style validated evaluation criteria are not
  implemented yet.
