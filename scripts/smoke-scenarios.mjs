// Smoke coverage for the Substation Intrusion and Chemical Spill Blackout
// scenarios, plus the expired-window after-action report.
// Usage: node scripts/smoke-scenarios.mjs   (server on port 3001)
import {
  assert,
  connectClient,
  createSoloExercise,
  getOperationStatus,
  solveGulfCoast,
  trackRoom,
  wait,
} from "./smoke-lib.mjs";

function verifyScenarioCommon(scenarioId, mission) {
  const sim = mission.simulation;
  assert(mission.scenarioId === scenarioId, `${scenarioId} loaded as the active scenario`);
  assert(Array.isArray(sim.injects) && sim.injects.length === 3, `${scenarioId} loads 3 timed scenario injects`);
  assert(
    sim.injects.every((inject) => inject.kind === "scenario" && inject.firedAtSec === null && inject.atSec > 0),
    `${scenarioId} injects start scheduled and undelivered`,
  );
  assert(sim.injects.every((inject) => inject.evaluationPrompt.length > 10), `${scenarioId} injects carry evaluation prompts`);
}

async function runScenario(scenarioId, checkInitial) {
  console.log(`\n[${scenarioId}]`);
  const timerBaseline = (await getOperationStatus()).activeSimulationTimers;
  const socket = await connectClient();
  const tracker = trackRoom(socket);
  const ctx = await createSoloExercise(socket, tracker, {
    scenarioId,
    playerName: `SOLO-${scenarioId.slice(0, 8)}`,
  });
  const started = tracker.room.mission;
  verifyScenarioCommon(scenarioId, started);
  checkInitial(started.simulation);

  const finished = await solveGulfCoast(socket, tracker, ctx);
  const mission = finished.mission;
  assert(mission.phase === "complete", `${scenarioId} reached phase=complete`);
  assert(mission.aar && mission.aar.outcome === "complete", `${scenarioId} AAR outcome is complete`);
  assert(mission.aar.overallScore > 0, `${scenarioId} AAR score=${mission.aar.overallScore} (${mission.aar.overallRating})`);

  const fired = mission.simulation.injects.filter((inject) => inject.firedAtSec !== null);
  assert(fired.length >= 1, `${scenarioId} fired ${fired.length} timed scenario inject(s) during the response`);
  assert(
    mission.evaluation.injectLog.length === fired.length,
    `${scenarioId} evaluation log records every fired inject (${mission.evaluation.injectLog.length})`,
  );
  assert(
    mission.aar.injectReviews.length === fired.length,
    `${scenarioId} AAR reviews every fired inject (${mission.aar.injectReviews.length})`,
  );
  assert(
    mission.aar.timeline.some((entry) => entry.kind === "inject"),
    `${scenarioId} AAR timeline includes inject entries`,
  );
  const timerAfter = await getOperationStatus();
  assert(
    timerAfter.activeSimulationTimers === timerBaseline,
    `${scenarioId} room tick timer stopped after finalization (${timerAfter.activeSimulationTimers} active)`,
  );

  socket.disconnect();
}

// ---------------------------------------------------------------------------
// 1. Substation Intrusion
// ---------------------------------------------------------------------------
await runScenario("substation_intrusion", (sim) => {
  assert(
    sim.power.generator.frequencyHz === 59.1 && sim.power.generator.voltagePu === 0.88,
    "substation_intrusion generator starts unstable at 59.1 Hz / 0.88 pu",
  );
  assert(
    sim.power.generator.phaseAngleDeg === 76 && sim.power.generator.slipHz === -0.9,
    "substation_intrusion starts with a 76 degree phase angle",
  );
  assert(
    sim.cyber.pivotCountdownSec > 0 && sim.cyber.pivotCountdownSec <= 24,
    `substation_intrusion cyber pivot countdown active (${sim.cyber.pivotCountdownSec}s)`,
  );
  assert(
    sim.water.trueRawConductivityUs === 1450 && sim.water.trueTurbidityNtu === 8.5 && sim.water.truePh === 6.8,
    "substation_intrusion raw-water diagnostic profile applied",
  );
  assert(
    sim.command.floodStageFt === 1.9 && sim.command.surgeRateFtPerMin === 0.03,
    "substation_intrusion flood profile starts lower at 1.9 ft",
  );
  assert(sim.cyber.telemetrySpoofActive && sim.power.breakers["52-EF1"].faulted, "substation_intrusion starts with spoofing and the EF-1 fault");
});

// ---------------------------------------------------------------------------
// 2. Chemical Spill Blackout
// ---------------------------------------------------------------------------
await runScenario("chemical_spill_blackout", (sim) => {
  assert(
    sim.water.trueRawConductivityUs === 3200 &&
      sim.water.trueTurbidityNtu === 46 &&
      sim.water.trueChlorineMgL === 0 &&
      sim.water.truePh === 5.2,
    "chemical_spill_blackout starts with severe raw-water contamination",
  );
  assert(sim.water.basinLevelPct === 43, "chemical_spill_blackout clearwell starts at 43%");
  assert(
    sim.power.generator.frequencyHz === 58.9 && sim.power.generator.voltagePu === 0.91,
    "chemical_spill_blackout generator starts at 58.9 Hz / 0.91 pu",
  );
  assert(
    sim.cyber.pivotCountdownSec > 0 && sim.cyber.pivotCountdownSec <= 42,
    `chemical_spill_blackout cyber pivot countdown active (${sim.cyber.pivotCountdownSec}s)`,
  );
  assert(
    sim.command.floodStageFt === 2.2 && sim.command.sectors.SOUTH_UNDERPASS.floodDepthFt === 3.8,
    "chemical_spill_blackout flood profile applied",
  );
  assert(sim.water.chemicalType === "none" && !sim.water.releaseAuthorized, "chemical_spill_blackout water starts untreated and quarantined");
});

// ---------------------------------------------------------------------------
// 3. Expired response window -> incomplete AAR
// ---------------------------------------------------------------------------
console.log("\n[expired window]");
{
  const timerBaseline = (await getOperationStatus()).activeSimulationTimers;
  const socket = await connectClient();
  const tracker = trackRoom(socket);
  await createSoloExercise(socket, tracker, {
    scenarioId: "gulf_coast_cascade",
    playerName: "EXPIRED-SOLO",
    durationSec: 2,
  });
  assert(tracker.room.mission.simulation.maxDurationSec === 2, "short 2-second exercise window applied");
  assert(tracker.room.mission.remainingSeconds === 2, "remaining time starts at the custom window");
  const runningTimers = await getOperationStatus();
  assert(
    runningTimers.activeSimulationTimers === timerBaseline + 1,
    "room tick timer is active while the exercise runs",
  );

  await wait(3700);
  const mission = tracker.room.mission;
  assert(mission.phase === "complete", "exercise closed when the response window expired");
  assert(mission.remainingSeconds === 0, "remaining time is 0 after expiry");
  assert(mission.aar !== null, "expired-window after-action report was generated");
  assert(mission.aar.outcome === "incomplete", `expired AAR outcome is incomplete (${mission.aar.overallRating} ${mission.aar.overallScore}/100)`);
  assert(mission.aar.elapsedSec >= 2, `expired AAR records elapsed time ${mission.aar.elapsedSec}s`);
  assert(mission.aar.overallScore < 100, `expired AAR score is penalised (${mission.aar.overallScore}/100)`);
  assert(mission.aar.missedOpportunities.length >= 4, `expired AAR lists ${mission.aar.missedOpportunities.length} missed opportunities`);
  assert(
    mission.aar.criticalDecisions.length === 5 &&
      mission.aar.criticalDecisions.every((decision) => decision.outcome === "needs_improvement"),
    "expired AAR marks all five decision points as needs_improvement",
  );
  assert(
    mission.aar.correctiveActions.some((item) => /critical objective\(s\) were not completed/.test(item.finding)),
    "expired AAR improvement plan addresses incomplete objectives",
  );
  assert(
    mission.events.some((event) => /RESPONSE WINDOW EXPIRED/.test(event.message)),
    "incident log records the response window expiry",
  );
  assert(mission.evaluation.actions.length === 0, "no workstation actions were recorded in the idle window");
  assert(
    mission.aar.injectReviews.length === mission.evaluation.injectLog.length,
    "expired AAR inject reviews match the evaluation inject log",
  );
  const stoppedTimers = await getOperationStatus();
  assert(
    stoppedTimers.activeSimulationTimers === timerBaseline,
    "room tick timer stopped after window expiry finalization",
  );

  socket.disconnect();
}

console.log("\nSCENARIO + EXPIRED-WINDOW SMOKE TESTS PASSED");
process.exit(0);
