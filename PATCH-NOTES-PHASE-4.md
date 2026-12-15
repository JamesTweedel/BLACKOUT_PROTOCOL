# BLACKOUT PROTOCOL — Phase 4 Patch Notes

## 1. Timed scenario injects (simulation engine)

- `simulation-engine.ts` now defines `InjectRecord`, `InjectEffects`, and
  `InjectArea`. Every scenario starts with three scheduled injects:
  - **Gulf Coast Cascade Failure:** NOAA surge gauge update at T+20s, secondary
    access road flooding at T+45s, saltwater plume reaches the clearwell at
    T+70s.
  - **Substation Intrusion:** attacker second pivot attempt at T+15s, voltage
    regulator set-point drift at T+40s, SCADA historian replay burst at T+65s.
  - **Chemical Spill Blackout:** solvent plume crosses the secondary intake at
    T+18s, retention pond overflow at T+42s, disinfection reagent delivery
    delayed at T+68s.
- Each inject has a title, message, severity, evaluation area, evaluation
  prompt, and optional state effects: flood stage, surge rate, raw-water
  turbidity/conductivity/chlorine, reported SCADA conductivity, generator
  voltage/frequency, cyber pivot countdown, shelter capacity, and rescue unit
  fuel.
- `applyScheduledInjects(sim)` fires due injects during the 1 Hz tick loop.
  `triggerInject(sim, injectId)` delivers a pending inject immediately.
  Fired injects add a radio message and apply their state effects once.

## 2. Exercise Controller mode

- New lobby role: **Exercise Controller** (`controller`, Instructor /
  Evaluator). In multiplayer rooms the controller takes one room seat, so a
  two-player room is one controller plus one responder; the four specialist
  roles remain open to responders.
- Controllers cannot operate specialist workstations (`ACCESS DENIED`).
  Responders cannot deliver injects (`ACCESS DENIED`).
- New Socket.IO event `controller_inject`:
  - `{ injectId }` delivers a pending scenario inject immediately (an inject
    cannot be delivered twice).
  - `{ title, message, severity, area, evaluationPrompt, delaySec, effects }`
    adds a controller inject. `delaySec: 0` fires now; a positive delay is
    scheduled on the exercise clock. Effect values are validated and clamped.
- `start_operation` accepts an optional `durationSec` (1–7200 seconds) to run a
  short drill; the default remains 1200 seconds.

## 3. Evaluation log and after-action report

- `mission.evaluation.injectLog` records every delivered inject with time,
  kind, severity, evaluation area, and prompt.
- Delivered injects are added to `mission.events` and to radio traffic
  (`EXERCISE CONTROL` for controller injects, `EOC-NET` for scenario injects).
- The mission screen shows an Exercise Controller console with:
  - exercise clock, scenario, injects delivered, recorded actions;
  - the inject schedule, with `DELIVER NOW` on pending injects;
  - an add-inject form (title, message, area, severity, delay, effect preset,
    evaluation prompt);
  - the evaluation inject log.
- After-action report additions:
  - `aar.injectReviews`: one review per delivered inject, including the
    evaluation prompt and whether an accepted workstation action followed
    within 60 seconds (`answered` / `unanswered`);
  - inject entries in the chronological timeline (kind `inject`);
  - decision-making score penalty (up to −20) for unanswered injects;
  - decision-making note with answered/delivered inject coverage;
  - corrective action when injects go unanswered.

## 4. Smoke coverage

- `scripts/smoke-lib.mjs`: shared Socket.IO client, room tracker, solo
  exercise setup, and the full Gulf Coast solution.
- `scripts/smoke-scenarios.mjs`:
  - **Substation Intrusion:** starting conditions (59.1 Hz / 0.88 pu, 76°
    phase angle, pivot timer, water profile, flood profile), 3 scheduled
    injects, full completion, AAR outcome complete, fired injects recorded in
    the evaluation log, AAR review, and timeline.
  - **Chemical Spill Blackout:** starting conditions (3200 µS/cm, 46 NTU,
    0 mg/L chlorine, pH 5.2, 43% basin, 58.9 Hz / 0.91 pu, 3.8 ft underpass),
    completion, AAR, and inject coverage.
  - **Expired window:** 2-second custom window closes the exercise, produces
    an `incomplete` AAR with elapsed time, missed opportunities, all five
    decision points marked `needs_improvement`, an improvement plan, the
    expiry entry in the incident log, and no recorded workstation actions.
- `scripts/smoke-controller.mjs`:
  - controller role assignment, controller/responder authority separation;
  - early scenario-inject delivery with flood-stage effect, evaluation log,
    incident log, and radio traffic; duplicate delivery rejected;
  - delayed controller inject scheduled and fired with turbidity effect and
    stored prompt;
  - full exercise completion with controller and responder;
  - AAR contains both injects, reviews them with the controller prompt,
    includes them in the timeline, identifies both players, and reports inject
    response coverage in decision-making.
- `npm run smoke` runs all three scripts in sequence against the server on
  port 3001.

## Verification performed

- `npm run build` (Vite client): passed.
- `npm run build:server`: passed.
- `api-server` `tsc --noEmit`: passed.
- `node scripts/smoke-multiplayer.mjs`: passed (Gulf Coast, two clients).
- `node scripts/smoke-scenarios.mjs`: passed (both new scenarios and expired
  window).
- `node scripts/smoke-controller.mjs`: passed.
- Browser check of the Exercise Controller console: role selection, controller
  workstation render, automatic timed inject firing at T+20s, manual early
  delivery of the T+45s inject, evaluation log update, and inject counter
  `2 / 3` were observed with no console errors.

## Known limits

- The expired-window finalization leaves the room interval timer running while
  the mission is paused; it does not emit further updates.
- Inject response review uses a simple 60-second "next accepted action" rule.
  It is an exercise heuristic, not a validated HSEEP evaluation method.
- Controller inject effects are numeric state deltas only; there are no
  multi-step inject chains yet.
