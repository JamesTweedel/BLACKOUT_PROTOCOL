// End-to-end smoke test for the authoritative simulation server.
// Usage: PORT=3001 node api-server/dist/index.mjs &  then  node scripts/smoke-multiplayer.mjs
import { io } from "socket.io-client";

const URL = process.env.SERVER_URL ?? "http://127.0.0.1:3001";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function connect(name) {
  return new Promise((resolve, reject) => {
    const socket = io(URL, { path: "/socket.io", transports: ["websocket"] });
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
    socket.name = name;
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    socket.timeout(5000).emit(event, payload, (err, ack) => {
      if (err) reject(new Error(`${event} timed out`));
      else if (!ack?.ok) reject(new Error(`${event}: ${ack?.error ?? "rejected"}`));
      else resolve(ack);
    });
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERT: ${message}`);
  console.log(`  ok  ${message}`);
}

const alice = await connect("alice");
const bob = await connect("bob");
let aliceRoom = null;
let bobRoom = null;
alice.on("room_update", (room) => {
  if (aliceRoom === null || room.roomCode === aliceRoom.roomCode) aliceRoom = room;
});
bob.on("room_update", (room) => {
  if (bobRoom === null || room.roomCode === bobRoom.roomCode) bobRoom = room;
});

// 1. Lobby and roles
const created = await emitAck(alice, "create_room", { playerName: "Alice", maxPlayers: 2 });
const roomCode = created.room.roomCode;
aliceRoom = created.room;
const joined = await emitAck(bob, "join_room", { playerName: "Bob", roomCode });
bobRoom = joined.room;
assert(roomCode.length === 6, `room created with code ${roomCode}`);
await wait(200);
assert(aliceRoom.players.length === 2, "second responder joined the room");

await emitAck(alice, "select_role", { roomCode, playerId: created.playerId, roleId: "engineer" });
await emitAck(bob, "select_role", { roomCode, playerId: joined.playerId, roleId: "hacker" });
assert(aliceRoom.players.some((p) => p.roleId === "engineer"), "engineer role assigned");

// 2. Start the flagship scenario
const started = await emitAck(alice, "start_operation", {
  roomCode,
  playerId: created.playerId,
  scenarioId: "gulf_coast_cascade",
});
assert(started.room.phase === "active", "operation started");
assert(started.room.mission.scenarioId === "gulf_coast_cascade", "Gulf Coast scenario loaded");
assert(started.room.mission.simulation.power.breakers["52-EF1"].faulted, "EF-1 ground fault present at start");

// 3. Tick loop advances both clients
await wait(2600);
assert(aliceRoom.mission.elapsedSeconds >= 2, `simulation clock advanced to ${aliceRoom.mission.elapsedSeconds}s`);
assert(bobRoom.mission.elapsedSeconds === aliceRoom.mission.elapsedSeconds, "both clients see the same clock");
assert(bobRoom.mission.revision === aliceRoom.mission.revision, "both clients see the same revision");

const sim = (who = "alice") => (who === "alice" ? aliceRoom : bobRoom).mission.simulation;
const crisis = () => aliceRoom.mission.crisis;

async function act(socket, playerId, workstation, targetId, operation, params) {
  const ack = await emitAck(socket, "sim_command", {
    roomCode,
    playerId,
    workstation,
    targetId,
    operation,
    params,
  });
  aliceRoom = ack.room;
  return ack.room;
}
async function reject(socket, playerId, workstation, targetId, operation, params, expect) {
  try {
    await emitAck(socket, "sim_command", { roomCode, playerId, workstation, targetId, operation, params });
    throw new Error(`expected rejection (${expect}) but command succeeded`);
  } catch (error) {
    if (!String(error.message).includes(expect)) throw error;
    console.log(`  ok  rejected: ${expect}`);
  }
}

// 4. Role authority is enforced server-side
await reject(alice, created.playerId, "hacker", "FW-OT-01", "SYNC_SOC_STATE", { ruleStaged: true }, "ACCESS DENIED");

// 5. Engineering: isolate fault, prove dead, earth, arm critical load, sync generator
await act(alice, created.playerId, "engineer", "52-EF1", "OPEN_BREAKER");
await reject(alice, created.playerId, "engineer", "LOTO-EF1", "TOGGLE_LOTO", undefined, "SAFETY INTERLOCK");
await act(alice, created.playerId, "engineer", "52-BT1", "OPEN_BREAKER");
await reject(alice, created.playerId, "engineer", "LOTO-EF1", "TOGGLE_LOTO", undefined, "ISOLATION INTERLOCK");
await act(alice, created.playerId, "engineer", "DS-EF1", "TOGGLE_DISCONNECTOR");
await act(alice, created.playerId, "engineer", "LOTO-EF1", "TOGGLE_LOTO");
await act(alice, created.playerId, "engineer", "DMM-04", "PROVE_METER");
for (const phase of ["A", "B", "C"]) {
  await act(alice, created.playerId, "engineer", "DMM-04", "MEASURE_PHASE", { phase });
}
await act(alice, created.playerId, "engineer", "DMM-04", "PROVE_METER");
await act(alice, created.playerId, "engineer", "ES-EF1", "TOGGLE_EARTH_SWITCH", { apply: true });
await act(alice, created.playerId, "engineer", "52-SH", "OPEN_BREAKER");
await act(alice, created.playerId, "engineer", "52-HOSP", "CLOSE_BREAKER");
await act(alice, created.playerId, "engineer", "52-WTP", "CLOSE_BREAKER");
await act(alice, created.playerId, "engineer", "52-COMM", "CLOSE_BREAKER");
await reject(alice, created.playerId, "engineer", "LOAD-BUS", "LOCK_LOAD_SHEET", undefined, "RESERVE VIOLATION");
await act(alice, created.playerId, "engineer", "LOAD-BUS", "LOCK_LOAD_SHEET");
assert(sim().power.loadSheetLocked, "15 MW critical load sheet locked");
await act(alice, created.playerId, "engineer", "GEN-1", "START_GENERATOR");
await act(alice, created.playerId, "engineer", "GEN-1", "TUNE_GENERATOR", { voltagePu: 1.0 });
await act(alice, created.playerId, "engineer", "GEN-1", "TUNE_GENERATOR", { frequencyHz: 59.85 });
// wait for the synchroscope needle to enter the +-8 degree window
let synced = false;
for (let attempt = 0; attempt < 12; attempt += 1) {
  await wait(1050);
  const angle = sim().power.generator.phaseAngleDeg;
  if (Math.abs(angle) <= 8) {
    // Match grid frequency once the needle is inside the window, then close.
    await act(alice, created.playerId, "engineer", "GEN-1", "TUNE_GENERATOR", { frequencyHz: 60.0 });
    synced = true;
    break;
  }
}
assert(synced, "synchroscope entered the +-8 degree window");
await act(alice, created.playerId, "engineer", "52-G1", "CLOSE_BREAKER");
assert(sim().power.busEnergized, "main bus energized at 13.8 kV");
assert(crisis().hospitalPowered, "hospital feeder powered");

// 6. Cyber: stage IOC, quarantine relay, re-key repeaters
await reject(alice, created.playerId, "strategist", "UNIT-ALPHA", "ASSIGN_AND_DISPATCH_UNIT", { facilityId: "DIALYSIS_CLINIC", routeId: "NORTH_RIDGE" }, "TELEMETRY UNVERIFIED");
await act(bob, joined.playerId, "hacker", "FW-OT-01", "SYNC_SOC_STATE", { ruleStaged: true });
await act(bob, joined.playerId, "hacker", "edge-relay-02", "SYNC_SOC_STATE", { relayIsolated: true });
assert(crisis().telemetryVerified, "telemetry authenticated after relay quarantine");
await act(bob, joined.playerId, "hacker", "RADIO-NET", "SYNC_SOC_STATE", { radioConfigured: true });
assert(sim().cyber.repeatersSynchronized, "dispatch repeaters synchronized on AES-256");

// 7. Water: isolate intake, bypass, calibrate, analyze, dose, assay, release
await wait(1200); // allow one simulation tick to propagate 52-WTP power to the plant
assert(sim().water.powered, "water plant feeder energized");
await act(alice, created.playerId, "technician", "XV-101", "SET_VALVE", { open: false });
await act(alice, created.playerId, "technician", "XV-202", "SET_VALVE", { open: true });
await act(alice, created.playerId, "technician", "P-204", "SET_PUMP", { running: true, targetFlowIndex: 72 });
await act(alice, created.playerId, "technician", "P-204", "PROVE_BYPASS_FLOW");
await act(alice, created.playerId, "technician", "CUSTODY", "LOG_SAMPLE_CUSTODY", { sampleId: "GC-RW-041", sealNumber: "SEAL-8841" });
await reject(alice, created.playerId, "technician", "LAB-BENCH", "CALIBRATE_BENCH", { condLow: 1413, condHigh: 12880, turbZero: 0, turbSpan: 20, ph4: 4, ph7: 6 }, "CALIBRATION REJECTED");
await act(alice, created.playerId, "technician", "LAB-BENCH", "CALIBRATE_BENCH", { condLow: 1413, condHigh: 12880, turbZero: 0, turbSpan: 20, ph4: 4, ph7: 7 });
await act(alice, created.playerId, "technician", "GC-RW-041", "COLLECT_AND_ANALYZE_RAW");
await reject(alice, created.playerId, "technician", "XV-305", "SET_VALVE", { open: true }, "QC QUARANTINE LOCKOUT");
await act(alice, created.playerId, "technician", "CHEM-SKID-1", "DOSE_CHEMICAL_BATCH", { chemical: "hypochlorite", lbs: 2085 });
for (const assay of ["turbidity", "conductivity", "residual"]) {
  await act(alice, created.playerId, "technician", "QA-LAB", "RUN_POST_ASSAY", { assay });
}
await act(alice, created.playerId, "technician", "QC-RELEASE", "SIGN_RELEASE_RECORD");
await act(alice, created.playerId, "technician", "XV-305", "SET_VALVE", { open: true });
assert(crisis().waterStatus === "safe", "water certified safe for distribution");

// 8. Command: dispatch, return, reconcile
await act(alice, created.playerId, "strategist", "UNIT-ALPHA", "ASSIGN_AND_DISPATCH_UNIT", { facilityId: "DIALYSIS_CLINIC", routeId: "NORTH_RIDGE" });
await act(alice, created.playerId, "strategist", "UNIT-BRAVO", "ASSIGN_AND_DISPATCH_UNIT", { facilityId: "CARE_HOME", routeId: "NORTH_RIDGE" });
for (let i = 0; i < 15; i += 1) {
  await wait(1000);
  if (
    sim().command.units["UNIT-ALPHA"].status === "ON_SCENE" &&
    sim().command.units["UNIT-BRAVO"].status === "ON_SCENE"
  ) {
    break;
  }
}
await wait(200);
assert(sim().command.units["UNIT-ALPHA"].status === "ON_SCENE", "UNIT-ALPHA on scene at dialysis clinic");
assert(sim().command.units["UNIT-BRAVO"].status === "ON_SCENE", "UNIT-BRAVO on scene at care home");
await act(alice, created.playerId, "strategist", "UNIT-ALPHA", "ORDER_SHELTER_RETURN");
await act(alice, created.playerId, "strategist", "UNIT-BRAVO", "ORDER_SHELTER_RETURN");
for (let i = 0; i < 15 && sim().command.reconciledEvacuees < 49; i += 1) await wait(1000);
assert(sim().command.reconciledEvacuees === 49, "all 49 priority evacuees reached the shelter");
await act(alice, created.playerId, "strategist", "EOC-MANIFEST", "RECONCILE_EVACUATION", { medicalCount: 18, careCount: 31, shelterCount: 49 });
await wait(300);

assert(aliceRoom.mission.phase === "complete", "mission reached phase=complete");
assert(bobRoom.mission.phase === "complete", "second client received completion");
assert(aliceRoom.mission.score > 0, `final score ${aliceRoom.mission.score}`);
const aar = aliceRoom.mission.aar;
assert(!!aar, "after-action report generated");
assert(aar.outcome === "complete", `AAR outcome=${aar.outcome}, rating=${aar.overallRating} (${aar.overallScore}/100)`);
assert(aar.performance.length === 7, "AAR scores all seven evaluation areas");
assert(aar.individuals.length === 2, "AAR includes both responders");
assert(aar.timeline.length > 10, `AAR timeline has ${aar.timeline.length} entries`);
assert(aar.safetyViolations.length >= 3, `AAR captured ${aar.safetyViolations.length} blocked safety events`);
assert(
  aar.errors.some((line) => line.includes("ISOLATION INTERLOCK")),
  "AAR captured procedural rejection detail",
);
assert(aar.correctiveActions.length > 0, "AAR includes an improvement plan");
assert(bobRoom.mission.aar?.overallScore === aar.overallScore, "second client received the same AAR");
console.log(`\nAAR: ${aar.overallRating} ${aar.overallScore}/100 · ${aar.timeline.length} timeline entries · ${aar.errors.length} errors`);

alice.disconnect();
bob.disconnect();
console.log("\nSMOKE TEST PASSED");
process.exit(0);
