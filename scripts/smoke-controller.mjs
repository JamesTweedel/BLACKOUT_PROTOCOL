// Smoke coverage for Exercise Controller mode:
// - controller role assignment
// - controller/responder authority separation
// - early delivery of a timed scenario inject
// - custom delayed controller inject with a state effect
// - injects recorded in the evaluation log, radio, events, AAR and timeline
// Usage: node scripts/smoke-controller.mjs   (server on port 3001)
import {
  assert,
  connectClient,
  emitAck,
  expectError,
  getOperationStatus,
  solveGulfCoast,
  trackRoom,
  wait,
} from "./smoke-lib.mjs";

// ---------------------------------------------------------------------------
// 1. Solo controller: never authorized for a specialist workstation.
// ---------------------------------------------------------------------------
console.log("\n[solo controller authority and timer]");
{
  const soloBaseline = (await getOperationStatus()).activeSimulationTimers;
  const soloController = await connectClient();
  const soloTrack = trackRoom(soloController);
  const soloSession = await emitAck(soloController, "join_solo", { playerName: "SOLO-CONTROLLER" });
  const soloRoom = soloSession.room.roomCode;
  soloTrack.code = soloRoom;
  soloTrack.room = soloSession.room;
  const soloRole = await emitAck(soloController, "select_role", {
    roomCode: soloRoom,
    playerId: soloSession.playerId,
    roleId: "controller",
  });
  soloTrack.room = soloRole.room;
  const soloStarted = await emitAck(soloController, "start_operation", {
    roomCode: soloRoom,
    playerId: soloSession.playerId,
    scenarioId: "gulf_coast_cascade",
    durationSec: 2,
  });
  soloTrack.room = soloStarted.room;
  const runningTimers = await getOperationStatus();
  assert(
    runningTimers.activeSimulationTimers === soloBaseline + 1,
    "solo controller exercise starts one room tick timer",
  );
  await expectError(
    emitAck(soloController, "sim_command", {
      roomCode: soloRoom,
      playerId: soloSession.playerId,
      workstation: "technician",
      targetId: "XV-101",
      operation: "SET_VALVE",
      params: { open: false },
    }),
    "ACCESS DENIED",
    "solo controller is blocked from an unassigned specialist workstation",
  );
  assert(
    soloTrack.room.mission.simulation.water.valves["XV-101"].open === true,
    "solo controller attempt changed no workstation state",
  );
  assert(
    soloTrack.room.mission.evaluation.actions.length === 0,
    "solo controller attempt is absent from the evaluation log",
  );
  await wait(3700);
  const soloMission = soloTrack.room.mission;
  assert(soloMission.phase === "complete", "solo controller exercise finalized at window expiry");
  assert(soloMission.aar !== null, "solo controller expired AAR generated");
  assert(
    soloMission.evaluation.actions.length === 0 && soloMission.aar.errors.length === 0,
    "solo controller attempt is absent from the expired AAR errors",
  );
  assert(
    soloMission.aar.safetyViolations.length === 0 && soloMission.aar.individuals.length === 0,
    "solo controller attempt is absent from safety violations and trainee reports",
  );
  const stoppedTimers = await getOperationStatus();
  assert(
    stoppedTimers.activeSimulationTimers === soloBaseline,
    "room tick timer stopped after the solo controller exercise finalized",
  );
  soloController.disconnect();
}

const timerBaseline = (await getOperationStatus()).activeSimulationTimers;
const controller = await connectClient();
const responder = await connectClient();
const controllerTrack = trackRoom(controller);
const responderTrack = trackRoom(responder);

console.log("\n[controller room setup]");
const created = await emitAck(controller, "create_room", { playerName: "IC-CONTROLLER", maxPlayers: 2 });
const roomCode = created.room.roomCode;
controllerTrack.code = roomCode;
controllerTrack.room = created.room;

const joined = await emitAck(responder, "join_room", { playerName: "ENG-RESPONDER", roomCode });
responderTrack.code = roomCode;
responderTrack.room = joined.room;

const controllerRole = await emitAck(controller, "select_role", {
  roomCode,
  playerId: created.playerId,
  roleId: "controller",
});
controllerTrack.room = controllerRole.room;
await emitAck(responder, "select_role", { roomCode, playerId: joined.playerId, roleId: "engineer" });
await wait(200);
assert(
  controllerTrack.room.players.some((player) => player.roleId === "controller"),
  "Exercise Controller role assigned in the lobby",
);

const started = await emitAck(controller, "start_operation", {
  roomCode,
  playerId: created.playerId,
  scenarioId: "gulf_coast_cascade",
});
controllerTrack.room = started.room;
assert(started.room.phase === "active", "controller-started exercise is active");

console.log("\n[authority separation]");
const actionsBeforeControllerAttempts = controllerTrack.room.mission.evaluation.actions.length;
await expectError(
  emitAck(controller, "sim_command", {
    roomCode,
    playerId: created.playerId,
    workstation: "engineer",
    targetId: "52-EF1",
    operation: "OPEN_BREAKER",
  }),
  "ACCESS DENIED",
  "controller is blocked from an assigned specialist workstation",
);
await expectError(
  emitAck(controller, "sim_command", {
    roomCode,
    playerId: created.playerId,
    workstation: "technician",
    targetId: "XV-101",
    operation: "SET_VALVE",
    params: { open: false },
  }),
  "ACCESS DENIED",
  "controller is blocked from an unassigned specialist workstation",
);
await expectError(
  emitAck(controller, "sim_command", {
    roomCode,
    playerId: created.playerId,
    workstation: "strategist",
    targetId: "UNIT-ALPHA",
    operation: "ASSIGN_AND_DISPATCH_UNIT",
    params: { facilityId: "DIALYSIS_CLINIC", routeId: "NORTH_RIDGE" },
  }),
  "ACCESS DENIED",
  "controller is blocked from the unassigned Incident Commander workstation",
);
await wait(200);
assert(
  controllerTrack.room.mission.simulation.water.valves["XV-101"].open === true &&
    controllerTrack.room.mission.simulation.command.units["UNIT-ALPHA"].status === "STAGED",
  "controller attempts changed no workstation state",
);
assert(
  controllerTrack.room.mission.evaluation.actions.length === actionsBeforeControllerAttempts,
  "controller workstation attempts are not recorded in the trainee evaluation log",
);
await expectError(
  emitAck(responder, "controller_inject", {
    roomCode,
    playerId: joined.playerId,
    title: "Unauthorized inject",
    message: "Responder must not deliver injects.",
  }),
  "ACCESS DENIED",
  "responder is blocked from controller injects",
);

console.log("\n[early scenario inject delivery]");
const pendingScenario = controllerTrack.room.mission.simulation.injects.find((inject) => inject.firedAtSec === null);
assert(!!pendingScenario, "scenario inject is pending at exercise start");
const floodBefore = controllerTrack.room.mission.simulation.command.floodStageFt;
const delivered = await emitAck(controller, "controller_inject", {
  roomCode,
  playerId: created.playerId,
  injectId: pendingScenario.id,
});
controllerTrack.room = delivered.room;
const firedScenario = controllerTrack.room.mission.simulation.injects.find((inject) => inject.id === pendingScenario.id);
assert(firedScenario.firedAtSec !== null, "scenario inject delivered by the controller");
assert(firedScenario.firedAtSec < firedScenario.atSec, "early delivery fires before the scheduled time");
assert(
  controllerTrack.room.mission.crisis !== undefined &&
    controllerTrack.room.mission.simulation.command.floodStageFt - floodBefore >= 0.3,
  "scenario inject state effect applied (flood stage +0.35 ft)",
);
assert(
  controllerTrack.room.mission.evaluation.injectLog.some((entry) => entry.id === pendingScenario.id),
  "delivered scenario inject recorded in the evaluation log",
);
assert(
  controllerTrack.room.mission.events.some((event) => event.message.includes(pendingScenario.title)),
  "delivered scenario inject added to the incident log",
);
assert(
  controllerTrack.room.mission.simulation.command.radioLog.some((line) => String(line.message).includes(pendingScenario.title)),
  "delivered scenario inject added to radio traffic",
);
await expectError(
  emitAck(controller, "controller_inject", {
    roomCode,
    playerId: created.playerId,
    injectId: pendingScenario.id,
  }),
  "already delivered",
  "same scenario inject cannot be delivered twice",
);

console.log("\n[custom delayed controller inject]");
const turbidityBefore = controllerTrack.room.mission.simulation.water.trueTurbidityNtu;
const customTitle = "Custom: Chlorine sensor calibration drift";
const scheduled = await emitAck(controller, "controller_inject", {
  roomCode,
  playerId: created.playerId,
  title: customTitle,
  message: "QA bench reports a drifting residual sensor. Verify clearwell readings before release.",
  severity: "warning",
  area: "procedures",
  evaluationPrompt: "Did the Water Quality Technician re-run residual assays before signing the release record?",
  delaySec: 2,
  effects: { waterTurbidityDeltaNtu: 4, floodStageDeltaFt: 0.2 },
});
controllerTrack.room = scheduled.room;
const scheduledInject = controllerTrack.room.mission.simulation.injects.find((inject) => inject.kind === "controller");
assert(!!scheduledInject, "controller inject added to the exercise schedule");
assert(scheduledInject.firedAtSec === null, "delayed controller inject is not fired yet");
assert(scheduledInject.atSec >= 2, `controller inject scheduled for T+${scheduledInject.atSec}s`);
assert(
  scheduledInject.evaluationPrompt.includes("residual assays") && scheduledInject.area === "procedures",
  "controller inject stores evaluation prompt and area",
);

await wait(3400);
const firedCustom = controllerTrack.room.mission.simulation.injects.find((inject) => inject.id === scheduledInject.id);
assert(firedCustom.firedAtSec !== null, "delayed controller inject fired on schedule");
assert(
  controllerTrack.room.mission.simulation.water.trueTurbidityNtu - turbidityBefore >= 3.9,
  "controller inject state effect applied (raw turbidity +4 NTU)",
);
assert(
  controllerTrack.room.mission.evaluation.injectLog.filter((entry) => entry.id === scheduledInject.id).length === 1,
  "timed controller inject recorded once in the evaluation log",
);

console.log("\n[complete exercise with controller and responder]");
const ctx = { roomCode, playerId: joined.playerId };
const finished = await solveGulfCoast(responder, responderTrack, ctx);
await wait(250);
const mission = finished.mission;
assert(mission.phase === "complete", "exercise reaches phase=complete");
const aar = mission.aar;
assert(!!aar, "after-action report generated");
assert(aar.outcome === "complete", `AAR outcome complete (${aar.overallRating} ${aar.overallScore}/100)`);

const deliveredIds = mission.evaluation.injectLog.map((entry) => entry.id);
assert(
  deliveredIds.includes(pendingScenario.id) && deliveredIds.includes(scheduledInject.id),
  "evaluation inject log contains both the scenario inject and the controller inject",
);
assert(aar.injectReviews.length === mission.evaluation.injectLog.length, "AAR reviews every delivered inject");
const customReview = aar.injectReviews.find((review) => review.id === scheduledInject.id);
assert(!!customReview, "AAR includes a review for the controller inject");
assert(customReview.evaluationPrompt.includes("residual assays"), "AAR keeps the controller evaluation prompt");
assert(
  customReview.outcome === "answered" || customReview.outcome === "unanswered",
  `controller inject review outcome=${customReview.outcome}`,
);
assert(
  aar.timeline.some((entry) => entry.kind === "inject" && entry.text.includes(customTitle)),
  "AAR timeline includes the controller inject",
);
assert(
  aar.timeline.some((entry) => entry.kind === "inject" && entry.text.includes(pendingScenario.title)),
  "AAR timeline includes the early scenario inject",
);
assert(
  aar.individuals.every((person) => person.roleId !== "controller" && person.playerName !== "IC-CONTROLLER"),
  "AAR individual reports cover trainees only",
);
assert(aar.individuals.length === 1, "AAR lists the single trainee responder");
assert(
  mission.evaluation.actions.every((action) => action.playerId === joined.playerId),
  "evaluation action log contains trainee actions only",
);
assert(
  !mission.evaluation.actions.some((action) => /ACCESS DENIED/i.test(action.message ?? "")),
  "controller attempts are absent from the evaluation action log",
);
assert(aar.errors.every((line) => !line.includes("ACCESS DENIED")), "controller attempts are absent from the AAR error log");
assert(aar.safetyViolations.length === 0, "controller attempts are not counted as safety violations");
assert(
  aar.performance.find((item) => item.area === "leadership")?.score === 100 &&
    aar.performance.find((item) => item.area === "teamwork")?.score === 100,
  "controller attempts did not lower leadership or teamwork scores",
);
const responderPerson = aar.individuals.find((person) => person.playerName === "ENG-RESPONDER");
assert(!!responderPerson && responderPerson.actionsAccepted > 0, "AAR records the responder's accepted actions");
assert(
  aar.performance.some((item) => item.area === "decision_making" && item.note.includes("inject")),
  "decision-making note reports inject response coverage",
);
const timerAfter = await getOperationStatus();
assert(
  timerAfter.activeSimulationTimers === timerBaseline,
  "room tick timer stopped after the controller exercise finalized",
);

controller.disconnect();
responder.disconnect();
console.log("\nCONTROLLER MODE SMOKE TEST PASSED");
process.exit(0);
