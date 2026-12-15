# BLACKOUT PROTOCOL — Phase 5 Patch Notes

## 1. Exercise Controller workstation authority

- `hasRoleAuthority` now rejects any player with role `controller` before the
  solo-room or unassigned-role rules run. The Exercise Controller can never
  operate a specialist workstation, including:
  - workstations assigned to another player;
  - workstations that no player has claimed yet;
  - workstations in a solo room.
- The rejection message for a controller attempt is:
  `ACCESS DENIED: Exercise Controller cannot operate specialist workstations or alter trainee actions.`

## 2. Controller attempts stay out of trainee records

- `recordAction` ignores any player with role `controller`.
- A rejected controller `sim_command` does not change workstation state, does
  not add an evaluation action, does not increment the mission revision, and
  does not emit a room update.
- After-action report individual reports now include trainees only.
  The controller still gets the evaluation inject log and inject reviews, but
  no rejected-action rows, error-log lines, safety violations, or individual
  trainee report.
- A responder's own rejected actions still enter the evaluation log as before.

## 3. Room tick timer stops at finalization

- The operations tick loop now stops the room interval timer as soon as
  `finalizeMission` runs, both on objective completion and on response-window
  expiry.
- `sim_command` also stops the room timer when its accepted action completes
  the mission.
- Added `getOperationStatus()` in `operations.ts`. It returns
  `{ activeRooms, activeSimulationTimers }` and is exposed by the API server
  at `GET /api/operation/status` for health checks and smoke tests. It exposes
  no player or session data.

## 4. Smoke coverage

- `scripts/smoke-lib.mjs` adds `getOperationStatus()`.
- `scripts/smoke-controller.mjs` adds:
  - a solo-controller exercise: timer starts, a technician valve command on
    an unassigned workstation is rejected with `ACCESS DENIED`, valve state
    is unchanged, the evaluation log stays empty, the expired AAR has no
    errors, safety violations, or trainee reports, and the timer stops;
  - multiplayer controller attempts on the assigned engineer workstation, the
    unassigned technician workstation, and the unassigned Incident Commander
    workstation: all are rejected, no workstation state changes, and no
    actions are added to the evaluation log;
  - final AAR checks with the full controller + responder exercise: trainee
    action log only, no `ACCESS DENIED` lines in the AAR error log, no safety
    violations, leadership and teamwork remain 100, controller is absent from
    individual reports, and the timer stops after completion.
- `scripts/smoke-scenarios.mjs` asserts that the room tick timer is active
  while a drill runs and returns to its baseline count after each scenario
  completes and after the expired window finalizes.

## Verification performed

- `api-server` `tsc --noEmit`: passed.
- `npm --prefix api-server run build`: passed.
- `node scripts/smoke-scenarios.mjs`: passed.
- `node scripts/smoke-controller.mjs`: passed.
- `node scripts/smoke-multiplayer.mjs`: passed.

## Known limits

- The status endpoint reports counts only. It cannot list timers per room.
- Controller inject delivery remains allowed before and during the active
  exercise, but is rejected after finalization by the existing phase check.
- Not built yet: photorealistic art, audio, real maps, weather effects, and
  animations; historical playback; and validated HSEEP evaluation criteria.
  The after-action report uses simple rules built from recorded actions.
- Electron packaging was not tested. Only the API server build, the web
  client build, and the smoke scripts were run.
