# BLACKOUT PROTOCOL — Phase 1 Patch Notes

## Changes

1. Corrected specialist routing in `simulation-engine.ts`:
   - `hacker` now routes to the cybersecurity subsystem (previously the engine checked for `cyber`).
   - `technician` now routes to the water-quality subsystem (previously the engine checked for `water`).
2. Corrected the `emitRoomAction` event type in `blackout-protocol/src/App.tsx` to include `sim_command` and remove the obsolete `rotate_tile` event.

## Verification performed

- TypeScript strict compilation of `simulation-engine.ts` completed successfully.
- Runtime smoke tests exercised all four specialist identities:
  - Hacker: SOC command accepted.
  - Technician: water-valve command reached the water subsystem and correctly enforced the QC quarantine interlock.
  - Engineer: breaker operation accepted.
  - Strategist: rescue-unit dispatch accepted.

## Not yet verified

- Full frontend build and Electron packaging were not run because this source archive does not include installed npm dependencies.
- Scenario starting conditions have not yet been differentiated; that is a separate next development task.
