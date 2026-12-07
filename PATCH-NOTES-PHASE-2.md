# BLACKOUT PROTOCOL — Phase 2 Patch Notes

## Phase 1 corrections retained

1. Corrected specialist routing in `simulation-engine.ts`:
   - `hacker` now routes to the cybersecurity subsystem.
   - `technician` now routes to the water-quality subsystem.
2. Corrected the `emitRoomAction` event type in `blackout-protocol/src/App.tsx` to include `sim_command` and remove obsolete `rotate_tile`.

## Scenario differentiation added

`createInitialSimulationState()` now applies distinct live starting conditions for each scenario instead of only storing a scenario ID and changing the briefing:

- **Gulf Coast Cascade:** retains the original baseline incident conditions.
- **Substation Intrusion:** begins with more severe generator instability, a 24-second cyber pivot countdown, and a different water/flood diagnostic profile.
- **Chemical Spill Blackout:** begins with more severe raw-water contamination indicators, lower basin level, a different flood profile, generator instability, and a 42-second cyber pivot countdown.

The existing specialist procedures and mission completion dependencies remain in place.

## Verification performed

- `tsc simulation-engine.ts --noEmit --target ES2022 --module ESNext --strict --skipLibCheck` passed.
- Runtime smoke tests passed for all four workstation identities.
- The technician smoke test confirmed the water subsystem is reached and its QC quarantine interlock rejects premature distribution-valve opening.
- Runtime checks confirmed all three scenarios produce distinct starting telemetry and operating conditions.
- TypeScript transpile/syntax checks passed for App.tsx, MissionScreen.tsx, SpecialistWorkstations.tsx, operations.ts, and simulation-engine.ts.

## Not yet verified

- Full Vite frontend build and Electron packaging were not run because npm dependencies are not installed in this extracted source archive.
- The alternate `api-server/src/lib/operations.ts` tree is separate from the packaged desktop build path. The root `package.json` build script compiles the root `operations.ts` together with `simulation-engine.ts`.
