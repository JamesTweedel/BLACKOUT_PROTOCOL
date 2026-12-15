// Shared helpers for the BLACKOUT PROTOCOL smoke tests.
// Every helper talks to the real Socket.IO server on SERVER_URL.
import { io } from "socket.io-client";

export const DEFAULT_URL = process.env.SERVER_URL ?? "http://127.0.0.1:3001";
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function connectClient(url = DEFAULT_URL) {
  return new Promise((resolve, reject) => {
    const socket = io(url, { path: "/socket.io", transports: ["websocket"] });
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

export function emitAck(socket, event, payload, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    socket.timeout(timeoutMs).emit(event, payload, (err, ack) => {
      if (err) reject(new Error(`${event} timed out`));
      else if (!ack?.ok) reject(new Error(`${event}: ${ack?.error ?? "rejected"}`));
      else resolve(ack);
    });
  });
}

export async function expectError(promise, expectedText, message) {
  try {
    await promise;
  } catch (error) {
    if (!String(error.message).includes(expectedText)) throw error;
    if (message) console.log(`  ok  ${message}`);
    return;
  }
  throw new Error(`ASSERT: expected "${expectedText}" but the command succeeded${message ? ` (${message})` : ""}`);
}

export function assert(condition, message) {
  if (!condition) throw new Error(`ASSERT: ${message}`);
  console.log(`  ok  ${message}`);
}

export async function getOperationStatus(url = DEFAULT_URL) {
  const res = await fetch(`${url}/api/operation/status`);
  if (!res.ok) throw new Error(`operation status request failed: ${res.status}`);
  return res.json();
}

export function trackRoom(socket) {
  const tracker = { room: null, code: null };
  socket.on("room_update", (room) => {
    if (tracker.code && room?.roomCode === tracker.code) tracker.room = room;
  });
  return tracker;
}

export async function createSoloExercise(
  socket,
  tracker,
  { scenarioId = "gulf_coast_cascade", playerName = "SMOKE-SOLO", durationSec } = {},
) {
  const session = await emitAck(socket, "join_solo", { playerName });
  tracker.code = session.room.roomCode;
  tracker.room = session.room;
  const started = await emitAck(socket, "start_operation", {
    roomCode: session.room.roomCode,
    playerId: session.playerId,
    scenarioId,
    ...(typeof durationSec === "number" ? { durationSec } : {}),
  });
  tracker.room = started.room;
  return { roomCode: session.room.roomCode, playerId: session.playerId };
}

export async function command(socket, tracker, ctx, workstation, targetId, operation, params) {
  const ack = await emitAck(socket, "sim_command", {
    roomCode: ctx.roomCode,
    playerId: ctx.playerId,
    workstation,
    targetId,
    operation,
    params,
  });
  tracker.room = ack.room;
  return ack.room;
}

// Full Gulf Coast solution. Works for solo rooms and for a multiplayer
// responder whose specialist roles are not assigned to another player
// (the exercise-controller room keeps all four specialist roles open).
export async function solveGulfCoast(socket, tracker, ctx) {
  const sim = () => tracker.room.mission.simulation;
  const act = (workstation, targetId, operation, params) =>
    command(socket, tracker, ctx, workstation, targetId, operation, params);

  // Power: isolate EF-1, prove dead, earth, arm critical load, synchronize GEN-1.
  await act("engineer", "52-EF1", "OPEN_BREAKER");
  await act("engineer", "52-BT1", "OPEN_BREAKER");
  await act("engineer", "DS-EF1", "TOGGLE_DISCONNECTOR");
  await act("engineer", "LOTO-EF1", "TOGGLE_LOTO");
  await act("engineer", "DMM-04", "PROVE_METER");
  for (const phase of ["A", "B", "C"]) {
    await act("engineer", "DMM-04", "MEASURE_PHASE", { phase });
  }
  await act("engineer", "DMM-04", "PROVE_METER");
  await act("engineer", "ES-EF1", "TOGGLE_EARTH_SWITCH", { apply: true });
  await act("engineer", "52-SH", "OPEN_BREAKER");
  for (const breaker of ["52-HOSP", "52-WTP", "52-COMM"]) {
    await act("engineer", breaker, "CLOSE_BREAKER");
  }
  await act("engineer", "LOAD-BUS", "LOCK_LOAD_SHEET");
  await act("engineer", "GEN-1", "START_GENERATOR");
  await act("engineer", "GEN-1", "TUNE_GENERATOR", { voltagePu: 1.0 });
  await act("engineer", "GEN-1", "TUNE_GENERATOR", { frequencyHz: 59.85 });
  let synced = false;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await wait(1000);
    if (Math.abs(sim().power.generator.phaseAngleDeg) <= 8) {
      await act("engineer", "GEN-1", "TUNE_GENERATOR", { frequencyHz: 60.0 });
      synced = true;
      break;
    }
  }
  if (!synced) throw new Error("ASSERT: synchroscope never entered the +-8 degree window");
  await act("engineer", "52-G1", "CLOSE_BREAKER");

  // Cyber: stage IOC, quarantine relay, re-key repeaters.
  await act("hacker", "FW-OT-01", "SYNC_SOC_STATE", { ruleStaged: true });
  await act("hacker", "edge-relay-02", "SYNC_SOC_STATE", { relayIsolated: true });
  await act("hacker", "RADIO-NET", "SYNC_SOC_STATE", { radioConfigured: true });

  // Water: wait one tick for 52-WTP power, then isolate, bypass, verify, dose, release.
  await wait(1200);
  await act("technician", "XV-101", "SET_VALVE", { open: false });
  await act("technician", "XV-202", "SET_VALVE", { open: true });
  await act("technician", "P-204", "SET_PUMP", { running: true, targetFlowIndex: 72 });
  await act("technician", "P-204", "PROVE_BYPASS_FLOW");
  await act("technician", "CUSTODY", "LOG_SAMPLE_CUSTODY", { sampleId: "GC-RW-041", sealNumber: "SEAL-8841" });
  await act("technician", "LAB-BENCH", "CALIBRATE_BENCH", {
    condLow: 1413,
    condHigh: 12880,
    turbZero: 0,
    turbSpan: 20,
    ph4: 4,
    ph7: 7,
  });
  await act("technician", "GC-RW-041", "COLLECT_AND_ANALYZE_RAW");
  await act("technician", "CHEM-SKID-1", "DOSE_CHEMICAL_BATCH", { chemical: "hypochlorite", lbs: 2085 });
  for (const assay of ["turbidity", "conductivity", "residual"]) {
    await act("technician", "QA-LAB", "RUN_POST_ASSAY", { assay });
  }
  await act("technician", "QC-RELEASE", "SIGN_RELEASE_RECORD");
  await act("technician", "XV-305", "SET_VALVE", { open: true });

  // Command: dispatch both units, wait on scene, return to shelter, reconcile.
  await act("strategist", "UNIT-ALPHA", "ASSIGN_AND_DISPATCH_UNIT", {
    facilityId: "DIALYSIS_CLINIC",
    routeId: "NORTH_RIDGE",
  });
  await act("strategist", "UNIT-BRAVO", "ASSIGN_AND_DISPATCH_UNIT", {
    facilityId: "CARE_HOME",
    routeId: "NORTH_RIDGE",
  });
  for (let i = 0; i < 16; i += 1) {
    await wait(1000);
    if (
      sim().command.units["UNIT-ALPHA"].status === "ON_SCENE" &&
      sim().command.units["UNIT-BRAVO"].status === "ON_SCENE"
    ) {
      break;
    }
  }
  await act("strategist", "UNIT-ALPHA", "ORDER_SHELTER_RETURN");
  await act("strategist", "UNIT-BRAVO", "ORDER_SHELTER_RETURN");
  for (let i = 0; i < 16; i += 1) {
    await wait(1000);
    if (sim().command.reconciledEvacuees >= 49) break;
  }
  await act("strategist", "EOC-MANIFEST", "RECONCILE_EVACUATION", {
    medicalCount: 18,
    careCount: 31,
    shelterCount: 49,
  });
  await wait(200);
  return tracker.room;
}
