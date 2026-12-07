import { randomBytes, randomUUID } from "node:crypto";
import type { Server as SocketServer, Socket } from "socket.io";
import {
  createInitialSimulationState,
  executeSimOperation,
  syncCrisisFromSimulation,
  tickSimulation,
  type ScenarioId,
  type SimRole,
  type SimulationState,
} from "./simulation-engine.js";

export type RoleId = "hacker" | "engineer" | "strategist" | "technician";
export type RoomMode = "multiplayer" | "solo";
export type RoomPhase = "lobby" | "active";
export type CrisisGridStatus = "unstable" | "isolated" | "generator_online" | "stable";
export type CrisisWaterStatus = "contaminated" | "intake_isolated" | "bypass_active" | "treated" | "safe";
export type CrisisCommsStatus = "compromised" | "verified" | "contained" | "restored";
export type CrisisEvacuationStatus = "not_started" | "north_route" | "south_route" | "complete";

export interface RoleDefinition {
  id: RoleId;
  name: string;
  specialty: string;
  capability: string;
}

export interface PlayerState {
  id: string;
  name: string;
  roleId: RoleId | null;
  connected: boolean;
  isHost: boolean;
  socketId: string | null;
  reconnectToken: string;
}

export interface CrisisLogEntry {
  turn: number;
  level: "info" | "warning" | "critical";
  text: string;
}

export interface CrisisState {
  turn: number;
  deadline: number;
  floodLevel: number;
  hospitalFuelHours: number;
  risk: number;
  gridStatus: CrisisGridStatus;
  loadPlan: "none" | "all_facilities" | "critical_services" | "hospital_only";
  hospitalPowered: boolean;
  waterStatus: CrisisWaterStatus;
  intakeInspected: boolean;
  bypassActive: boolean;
  treatmentApplied: boolean;
  waterTested: boolean;
  commsStatus: CrisisCommsStatus;
  telemetryVerified: boolean;
  intrusionContained: boolean;
  evacuationStatus: CrisisEvacuationStatus;
  boatsDeployed: boolean;
  resources: {
    generatorFuel: number;
    treatmentKits: number;
    rescueBoats: number;
  };
  log: CrisisLogEntry[];
}

export interface MissionSnapshot {
  phase: "active" | "complete";
  scenarioId: ScenarioId;
  revision: number;
  briefing: string;
  crisis: CrisisState;
  simulation: SimulationState;
  gridSize: number;
  powerDeployed: boolean;
  remainingSeconds: number;
  elapsedSeconds: number;
  score: number;
  nodes: unknown[];
  cells: unknown[];
  targets: unknown[];
  events: Array<{
    id: string;
    time: string;
    level: "info" | "warning" | "critical";
    message: string;
  }>;
}

export interface RoomState {
  roomCode: string;
  capacity: number;
  mode: RoomMode;
  phase: RoomPhase;
  hostPlayerId: string;
  players: PlayerState[];
  mission: MissionSnapshot | null;
}

export type PublicPlayerState = Omit<PlayerState, "socketId" | "reconnectToken">;
export interface PublicRoomState extends Omit<RoomState, "players"> {
  players: PublicPlayerState[];
}

export type AckResult =
  | { ok: true; room: PublicRoomState; playerId?: string; reconnectToken?: string }
  | { ok: false; error: string };

const ROLES: RoleDefinition[] = [
  {
    id: "hacker",
    name: "Cybersecurity Analyst",
    specialty: "Network Intrusion & Communications",
    capability: "Authenticates telemetry, contains relay intrusions, and restores encrypted emergency comms.",
  },
  {
    id: "engineer",
    name: "Power Systems Engineer",
    specialty: "Microgrid & Load Balancing",
    capability: "Isolates faulted feeders, prioritizes hospital power, and stabilizes generation.",
  },
  {
    id: "technician",
    name: "Water Quality Technician",
    specialty: "Potable Water & Contamination Control",
    capability: "Inspects intake valves, routes clean bypass water, and verifies treatment safety.",
  },
  {
    id: "strategist",
    name: "Incident Commander",
    specialty: "Evacuation & Resource Allocation",
    capability: "Coordinates safe evacuation corridors and deploys high-water rescue teams.",
  },
];

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rooms = new Map<string, RoomState>();
const socketIndex = new Map<string, { roomCode: string; playerId: string }>();
const roomTimers = new Map<string, NodeJS.Timeout>();

function stopRoomSimulationLoop(roomCode: string): void {
  const timer = roomTimers.get(roomCode);
  if (timer) {
    clearInterval(timer);
    roomTimers.delete(roomCode);
  }
}

function startRoomSimulationLoop(io: SocketServer, roomCode: string): void {
  stopRoomSimulationLoop(roomCode);

  const timer = setInterval(() => {
    const room = rooms.get(roomCode);
    if (!room || room.phase !== "active" || !room.mission) {
      stopRoomSimulationLoop(roomCode);
      return;
    }

    const anyConnected = room.players.some((p) => p.connected);
    room.mission.simulation.paused = !anyConnected || room.mission.phase === "complete";
    if (room.mission.simulation.paused) {
      return;
    }

    tickSimulation(room.mission.simulation, 1);
    syncCrisisFromSimulation(room.mission.crisis, room.mission.simulation);
    room.mission.elapsedSeconds = room.mission.simulation.elapsedSec;
    room.mission.remainingSeconds = Math.max(
      0,
      room.mission.simulation.maxDurationSec - room.mission.simulation.elapsedSec,
    );
    room.mission.revision += 1;

    if (isMissionComplete(room.mission.crisis)) {
      room.mission.phase = "complete";
      room.mission.score = Math.max(100, 1200 - room.mission.crisis.risk * 100);
    }

    emitRoom(io, room);
  }, 1000);

  roomTimers.set(roomCode, timer);
}

export function getOperationConfig() {
  return {
    minimumPlayers: 2,
    maximumPlayers: 4,
    roomCodeLength: 6,
    roles: ROLES,
  };
}

function toPublicRoom(room: RoomState): PublicRoomState {
  return {
    roomCode: room.roomCode,
    capacity: room.capacity,
    mode: room.mode,
    phase: room.phase,
    hostPlayerId: room.hostPlayerId,
    players: room.players.map(({ socketId: _s, reconnectToken: _t, ...player }) => player),
    mission: room.mission,
  };
}

function generateRoomCode(): string {
  let code = "";
  do {
    code = Array.from(randomBytes(6), (byte) => ROOM_CODE_ALPHABET[byte % ROOM_CODE_ALPHABET.length]).join("");
  } while (rooms.has(code));
  return code;
}

function normalizeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < 2 || trimmed.length > 24) return null;
  return trimmed;
}

function normalizeRoomCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return cleaned.length === 6 ? cleaned : null;
}

function isRoleId(value: unknown): value is RoleId {
  return value === "hacker" || value === "engineer" || value === "strategist" || value === "technician";
}

function createMission(scenarioId: ScenarioId = "gulf_coast_cascade"): MissionSnapshot {
  const simulation = createInitialSimulationState(scenarioId);

  const briefings: Record<ScenarioId, string> = {
    gulf_coast_cascade:
      "Category 4 storm surge has overwhelmed coastal defenses. Utility power is unstable, raw water intake is suspected of saltwater intrusion, flood telemetry shows conflicting sensor readings, and low-lying neighborhoods require coordinated evacuation.",
    substation_intrusion:
      "A coordinated cyber-physical intrusion has spoofed substation telemetry, induced a rogue breaker trip on EF-1, and destabilized turbine voltage control while regional water and emergency comms remain degraded.",
    chemical_spill_blackout:
      "A rail derailment upstream has triggered a substation lockout and released an industrial solvent plume toward the municipal water intake. Isolate the plant, switch to reservoir bypass, and evacuate vulnerable sectors.",
  };

  const crisis: CrisisState = {
    turn: 0,
    deadline: 18,
    floodLevel: 3.1,
    hospitalFuelHours: 6.0,
    risk: 0,
    gridStatus: "unstable",
    loadPlan: "none",
    hospitalPowered: false,
    waterStatus: "contaminated",
    intakeInspected: false,
    bypassActive: false,
    treatmentApplied: false,
    waterTested: false,
    commsStatus: "compromised",
    telemetryVerified: false,
    intrusionContained: false,
    evacuationStatus: "not_started",
    boatsDeployed: false,
    resources: {
      generatorFuel: 1,
      treatmentKits: 1,
      rescueBoats: 2,
    },
    log: [
      {
        turn: 0,
        level: "critical",
        text: "INCIDENT INITIATED: Utility feeder faulted, water intake alarm active, and flood gauge telemetry out of sync.",
      },
    ],
  };

  return {
    phase: "active",
    scenarioId,
    revision: 1,
    briefing: briefings[scenarioId],
    crisis,
    simulation,
    gridSize: 4,
    powerDeployed: false,
    remainingSeconds: simulation.maxDurationSec,
    elapsedSeconds: 0,
    score: 0,
    nodes: [],
    cells: [],
    targets: [],
    events: [
      {
        id: randomUUID(),
        time: "00:00",
        level: "critical",
        message: crisis.log[0].text,
      },
    ],
  };
}

function appendLog(mission: MissionSnapshot, level: CrisisLogEntry["level"], text: string): void {
  const entry: CrisisLogEntry = {
    turn: mission.crisis.turn,
    level,
    text,
  };
  mission.crisis.log.push(entry);
  mission.events.unshift({
    id: randomUUID(),
    time: `T+${String(mission.crisis.turn).padStart(2, "0")}`,
    level,
    message: text,
  });
}

function advanceIncidentClock(mission: MissionSnapshot, extraFlood = 0): void {
  const c = mission.crisis;
  c.turn += 1;
  c.floodLevel = Number((c.floodLevel + 0.28 + extraFlood).toFixed(2));
  if (!c.hospitalPowered) {
    c.hospitalFuelHours = Number(Math.max(0, c.hospitalFuelHours - 0.5).toFixed(1));
    if (c.hospitalFuelHours === 0) {
      c.risk += 3;
      appendLog(mission, "critical", "Hospital backup generator exhausted. Emergency life-support systems critical.");
    }
  }
}

function isMissionComplete(c: CrisisState): boolean {
  return (
    c.hospitalPowered &&
    c.waterStatus === "safe" &&
    c.commsStatus === "restored" &&
    c.evacuationStatus === "complete"
  );
}

function requiredRoleForAction(actionId: string): RoleId | null {
  switch (actionId) {
    case "isolate_feeder":
    case "select_load_plan":
    case "dispatch_generator":
      return "engineer";
    case "inspect_intake":
    case "activate_bypass":
    case "treat_water":
    case "test_water":
      return "technician";
    case "verify_telemetry":
    case "contain_intrusion":
    case "restore_comms":
      return "hacker";
    case "issue_evacuation":
    case "deploy_boats":
    case "complete_evacuation":
      return "strategist";
    default:
      return null;
  }
}

function hasRoleAuthority(room: RoomState, player: PlayerState, role: RoleId): boolean {
  if (room.mode === "solo") return true;
  if (player.roleId === role) return true;
  const roleAssignedToAnyone = room.players.some((member) => member.roleId === role);
  return !roleAssignedToAnyone;
}

function applyCrisisAction(mission: MissionSnapshot, actionId: string, choiceId?: string): string | null {
  const c = mission.crisis;
  if (mission.phase === "complete") {
    return "The incident has already been resolved.";
  }
  if (c.turn >= c.deadline) {
    return "The operational response window has expired.";
  }

  switch (actionId) {
    case "isolate_feeder": {
      if (c.gridStatus !== "unstable") return "The faulted feeder has already been isolated.";
      if (choiceId !== "52-EF1:OPEN|VT:DEAD-ABC|GROUND:APPLIED|TIE:OPEN") {
        return "Complete the switching sequence, prove zero voltage on all three phases, and apply ground before filing the switching sheet.";
      }
      c.gridStatus = "isolated";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "SWITCHGEAR ISOLATED: East feeder 52-EF1 opened, tested dead across A/B/C, and grounded.");
      break;
    }

    case "select_load_plan": {
      if (c.gridStatus !== "isolated") return "Isolate the faulted utility feeder before configuring microgrid load priority.";
      if (choiceId !== "H:8|W:5|R:2|S:0") {
        return "Select the 15 MW critical-services load sheet (Hospital 8 MW, Water 5 MW, Radio 2 MW; Shelter shed) to preserve 3 MW reserve.";
      }
      c.loadPlan = "critical_services";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "LOAD SHEET LOCKED: 15 MW critical services armed with 3 MW spinning reserve.");
      break;
    }

    case "dispatch_generator": {
      if (c.gridStatus !== "isolated" || c.loadPlan !== "critical_services") {
        return "Isolate the faulted feeder and lock the 15 MW critical load sheet before synchronizing the generator.";
      }
      const match = /^G:15\|F:(59\.9|60\.0|60\.1)\|V:(0\.9[7-9]|1\.0[0-3])\|P:(-?[0-5])$/.exec(choiceId ?? "");
      if (!match) {
        return "Synchronize frequency (59.9–60.1 Hz), voltage (0.97–1.03 pu), and phase angle (±5°) before closing 52-G1.";
      }
      c.resources.generatorFuel = Math.max(0, c.resources.generatorFuel - 1);
      c.gridStatus = "stable";
      c.hospitalPowered = true;
      mission.powerDeployed = true;
      advanceIncidentClock(mission);
      appendLog(mission, "info", "MICROGRID SYNCHRONIZED: Breaker 52-G1 closed; hospital, water plant, and radio online.");
      break;
    }

    case "inspect_intake": {
      if (c.intakeInspected) return "The raw water intake has already been inspected and isolated.";
      if (choiceId !== "XV101:CLOSED|COND:8900|BASE:420") {
        return "Close raw intake XV-101, complete sample custody and calibration, and analyze the raw-water sample first.";
      }
      c.intakeInspected = true;
      c.waterStatus = "intake_isolated";
      advanceIncidentClock(mission);
      appendLog(mission, "warning", "RAW INTAKE ISOLATED: Lab analysis confirmed 8,900 µS/cm salinity intrusion against 420 µS/cm baseline.");
      break;
    }

    case "activate_bypass": {
      if (!c.intakeInspected) return "Inspect and isolate the contaminated raw intake before opening the bypass loop.";
      if (!c.hospitalPowered) return "Transfer pumps require microgrid power from the Power Systems Engineer.";
      const match = /^BYPASS:OPEN\|OUTLET:ISOLATED\|PUMP:ON\|FLOW:(6[8-9]|7[0-6])$/.exec(choiceId ?? "");
      if (!match) {
        return "Keep distribution isolated, open bypass XV-202, and stabilize transfer pump P-204 inside the 68–76 flow index band.";
      }
      c.bypassActive = true;
      c.waterStatus = "bypass_active";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "BYPASS ACTIVE: Clean reservoir loop established with distribution outlet XV-305 quarantined.");
      break;
    }

    case "treat_water": {
      if (!c.bypassActive) return "Activate the clean reservoir bypass before applying chemical treatment.";
      if (choiceId !== "2085|hypochlorite|quarantine") {
        return "Calculate stock mass (2,085 lb of 12% sodium hypochlorite) and keep distribution quarantined.";
      }
      c.resources.treatmentKits = Math.max(0, c.resources.treatmentKits - 1);
      c.treatmentApplied = true;
      c.waterStatus = "treated";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "CHEMICAL BATCH DOSED: 2,085 lb 12% sodium hypochlorite applied; distribution remains quarantined pending lab release.");
      break;
    }

    case "test_water": {
      if (!c.treatmentApplied) return "Apply the emergency treatment cycle before running post-treatment quality testing.";
      if (choiceId !== "C:99|S:0.6|R:70") {
        return "Complete all three post-treatment laboratory assays before signing the independent release record.";
      }
      c.waterTested = true;
      c.waterStatus = "safe";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "WATER VERIFIED SAFE: Independent lab release signed; potable water cleared for hospital and shelter.");
      break;
    }

    case "verify_telemetry": {
      if (c.telemetryVerified) return "Flood telemetry has already been authenticated.";
      if (choiceId !== "radar|gauge-b|198.51.100.24|udp-replay|udp|47808|5|0.2|2|0") {
        return "Complete packet capture inspection, independent sensor correlation, and scoped firewall replay testing first.";
      }
      c.telemetryVerified = true;
      c.commsStatus = "verified";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "TELEMETRY VERIFIED: Replay attack from 198.51.100.24 isolated; weather radar and Gauge B confirmed.");
      break;
    }

    case "contain_intrusion": {
      if (!c.telemetryVerified) return "Verify flood telemetry and stage the scoped IOC rule before isolating edge-relay-02.";
      if (choiceId !== "edge-relay-02|udp|47808|3/3") {
        return "Isolate edge-relay-02 and pass all three post-quarantine validation checks first.";
      }
      c.intrusionContained = true;
      c.commsStatus = "contained";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "INTRUSION CONTAINED: edge-relay-02 quarantined; management SSH preserved and replay path severed.");
      break;
    }

    case "restore_comms": {
      if (!c.intrusionContained) return "Contain the relay intrusion before restoring the dispatch radio backbone.";
      if (choiceId !== "R1:7:AES-256|R2:7:AES-256|KEY:INCIDENT-26|AUDIT:PASS") {
        return "Configure repeater R2 to Channel 7 / AES-256 / INCIDENT-26 and pass the configuration audit first.";
      }
      c.commsStatus = "restored";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "COMMS RESTORED: Dispatch repeaters R1 and R2 synchronized on Channel 7 with AES-256 encryption.");
      break;
    }

    case "issue_evacuation": {
      if (!c.telemetryVerified) {
        return "Authenticate flood telemetry with the Cybersecurity Analyst before authorizing an evacuation route.";
      }
      if (!choiceId || !choiceId.startsWith("north_route|")) {
        c.risk += 2;
        advanceIncidentClock(mission, 0.15);
        appendLog(mission, "critical", "ROUTE HAZARD: South Underpass is submerged. Reroute via North Ridge Road.");
        return "South Underpass is flooded and impassable. Select North Ridge Road and assign both rescue teams to priority sectors.";
      }
      c.evacuationStatus = "north_route";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "EVACUATION ROUTE AUTHORIZED: North Ridge corridor and priority medical/care sectors tasked.");
      break;
    }

    case "deploy_boats": {
      if (c.evacuationStatus !== "north_route") return "Authorize the North Ridge evacuation corridor before deploying high-water teams.";
      if (c.boatsDeployed) return "High-water rescue elements have already been deployed.";
      c.boatsDeployed = true;
      advanceIncidentClock(mission);
      appendLog(mission, "info", "RESCUE ELEMENTS DEPLOYED: High-water teams en route to Dialysis Clinic and Care Home.");
      break;
    }

    case "complete_evacuation": {
      if (!c.boatsDeployed) return "Deploy high-water rescue teams before closing evacuation accountability.";
      if (c.commsStatus !== "restored") {
        return "Restore encrypted emergency radio communications before reconciling field evacuation manifests.";
      }
      if (choiceId !== "MED:18|CARE:31|SHELTER:49|COMMS:RESTORED") {
        return "Verify manifests against dispatch rosters (18 Dialysis + 31 Care Home = 49 total arrivals at North Ridge Shelter).";
      }
      c.evacuationStatus = "complete";
      advanceIncidentClock(mission);
      appendLog(mission, "info", "EVACUATION COMPLETE: All 49 priority patients and residents accounted for at North Ridge Shelter.");
      break;
    }

    default:
      return "Unsupported incident command.";
  }

  if (isMissionComplete(c)) {
    mission.phase = "complete";
    mission.score = Math.max(100, 1200 - c.risk * 100);
    appendLog(mission, "info", "ALL FOUR CRITICAL INFRASTRUCTURE OBJECTIVES SECURED.");
  }

  return null;
}

function emitRoom(io: SocketServer, room: RoomState): void {
  io.to(room.roomCode).emit("room_update", toPublicRoom(room));
}

function removePlayerFromSocketIndex(socketId: string): void {
  socketIndex.delete(socketId);
}

function leaveRoom(io: SocketServer, roomCode: string, playerId: string): PublicRoomState | null {
  const room = rooms.get(roomCode);
  if (!room) return null;

  const index = room.players.findIndex((player) => player.id === playerId);
  if (index === -1) return toPublicRoom(room);

  const [removed] = room.players.splice(index, 1);
  if (removed?.socketId) {
    removePlayerFromSocketIndex(removed.socketId);
  }

  if (room.players.length === 0) {
    stopRoomSimulationLoop(roomCode);
    rooms.delete(roomCode);
    return null;
  }

  if (room.hostPlayerId === playerId || !room.players.some((player) => player.isHost)) {
    const nextHost = room.players.find((player) => player.connected) ?? room.players[0];
    room.hostPlayerId = nextHost.id;
    room.players.forEach((player) => {
      player.isHost = player.id === nextHost.id;
    });
  }

  emitRoom(io, room);
  return toPublicRoom(room);
}

export function registerOperationHandlers(io: SocketServer): void {
  io.on("connection", (socket: Socket) => {
    const respond = (ack: unknown, payload: AckResult) => {
      if (typeof ack === "function") {
        (ack as (result: AckResult) => void)(payload);
      }
    };

    const bindPlayerSocket = (room: RoomState, player: PlayerState) => {
      if (player.socketId && player.socketId !== socket.id) {
        removePlayerFromSocketIndex(player.socketId);
      }
      player.socketId = socket.id;
      player.connected = true;
      socketIndex.set(socket.id, { roomCode: room.roomCode, playerId: player.id });
      void socket.join(room.roomCode);
    };

    socket.on("create_room", (payload: Record<string, unknown>, ack?: unknown) => {
      const playerName = normalizeName(payload?.playerName);
      if (!playerName) {
        respond(ack, { ok: false, error: "Enter a responder callsign between 2 and 24 characters." });
        return;
      }

      const rawCapacity = Number(payload?.maxPlayers ?? 4);
      const capacity = [2, 3, 4].includes(rawCapacity) ? rawCapacity : 4;
      const roomCode = generateRoomCode();
      const playerId = randomUUID();
      const reconnectToken = randomBytes(16).toString("hex");

      const host: PlayerState = {
        id: playerId,
        name: playerName,
        roleId: null,
        connected: true,
        isHost: true,
        socketId: socket.id,
        reconnectToken,
      };

      const room: RoomState = {
        roomCode,
        capacity,
        mode: "multiplayer",
        phase: "lobby",
        hostPlayerId: playerId,
        players: [host],
        mission: null,
      };

      rooms.set(roomCode, room);
      bindPlayerSocket(room, host);
      const publicRoom = toPublicRoom(room);
      respond(ack, { ok: true, room: publicRoom, playerId, reconnectToken });
      emitRoom(io, room);
    });

    socket.on("join_solo", (payload: Record<string, unknown>, ack?: unknown) => {
      const playerName = normalizeName(payload?.playerName);
      if (!playerName) {
        respond(ack, { ok: false, error: "Enter a responder callsign between 2 and 24 characters." });
        return;
      }

      const roomCode = generateRoomCode();
      const playerId = randomUUID();
      const reconnectToken = randomBytes(16).toString("hex");

      const operator: PlayerState = {
        id: playerId,
        name: playerName,
        roleId: null,
        connected: true,
        isHost: true,
        socketId: socket.id,
        reconnectToken,
      };

      const room: RoomState = {
        roomCode,
        capacity: 1,
        mode: "solo",
        phase: "lobby",
        hostPlayerId: playerId,
        players: [operator],
        mission: null,
      };

      rooms.set(roomCode, room);
      bindPlayerSocket(room, operator);
      const publicRoom = toPublicRoom(room);
      respond(ack, { ok: true, room: publicRoom, playerId, reconnectToken });
      emitRoom(io, room);
    });

    socket.on("join_room", (payload: Record<string, unknown>, ack?: unknown) => {
      const roomCode = normalizeRoomCode(payload?.roomCode);
      const playerName = normalizeName(payload?.playerName);
      if (!roomCode) {
        respond(ack, { ok: false, error: "Enter a valid 6-character operation room code." });
        return;
      }
      if (!playerName) {
        respond(ack, { ok: false, error: "Enter a responder callsign between 2 and 24 characters." });
        return;
      }

      const room = rooms.get(roomCode);
      if (!room) {
        respond(ack, { ok: false, error: "Operation room not found. Verify the access code." });
        return;
      }

      const existingId = typeof payload?.playerId === "string" ? payload.playerId : "";
      const existingToken = typeof payload?.reconnectToken === "string" ? payload.reconnectToken : "";
      if (existingId && existingToken) {
        const returning = room.players.find(
          (player) => player.id === existingId && player.reconnectToken === existingToken,
        );
        if (returning) {
          returning.name = playerName;
          bindPlayerSocket(room, returning);
          const publicRoom = toPublicRoom(room);
          respond(ack, {
            ok: true,
            room: publicRoom,
            playerId: returning.id,
            reconnectToken: returning.reconnectToken,
          });
          emitRoom(io, room);
          return;
        }
      }

      if (room.mode === "solo") {
        respond(ack, { ok: false, error: "This channel is configured for solo response." });
        return;
      }
      if (room.phase !== "lobby") {
        respond(ack, { ok: false, error: "This operation is already underway and closed to new responders." });
        return;
      }
      if (room.players.length >= room.capacity) {
        respond(ack, { ok: false, error: "This response room has reached full capacity." });
        return;
      }

      const playerId = randomUUID();
      const reconnectToken = randomBytes(16).toString("hex");
      const joined: PlayerState = {
        id: playerId,
        name: playerName,
        roleId: null,
        connected: true,
        isHost: false,
        socketId: socket.id,
        reconnectToken,
      };

      room.players.push(joined);
      bindPlayerSocket(room, joined);
      const publicRoom = toPublicRoom(room);
      respond(ack, { ok: true, room: publicRoom, playerId, reconnectToken });
      emitRoom(io, room);
    });

    socket.on("reconnect_player", (payload: Record<string, unknown>, ack?: unknown) => {
      const roomCode = normalizeRoomCode(payload?.roomCode);
      const playerId = typeof payload?.playerId === "string" ? payload.playerId : "";
      const reconnectToken = typeof payload?.reconnectToken === "string" ? payload.reconnectToken : "";
      if (!roomCode || !playerId || !reconnectToken) {
        respond(ack, { ok: false, error: "Saved operation credentials are incomplete." });
        return;
      }

      const room = rooms.get(roomCode);
      if (!room) {
        respond(ack, { ok: false, error: "Saved operation channel is no longer active." });
        return;
      }

      const player = room.players.find(
        (member) => member.id === playerId && member.reconnectToken === reconnectToken,
      );
      if (!player) {
        respond(ack, { ok: false, error: "Session credentials could not be verified for this channel." });
        return;
      }

      bindPlayerSocket(room, player);
      const publicRoom = toPublicRoom(room);
      respond(ack, {
        ok: true,
        room: publicRoom,
        playerId: player.id,
        reconnectToken: player.reconnectToken,
      });
      emitRoom(io, room);
    });

    const resolveMember = (payload: Record<string, unknown>): { room: RoomState; player: PlayerState } | { error: string } => {
      const indexed = socketIndex.get(socket.id);
      const roomCode = normalizeRoomCode(payload?.roomCode) ?? indexed?.roomCode ?? null;
      const playerId = typeof payload?.playerId === "string" ? payload.playerId : indexed?.playerId ?? "";
      if (!roomCode || !playerId) {
        return { error: "Channel session is unavailable." };
      }
      const room = rooms.get(roomCode);
      if (!room) {
        return { error: "Operation room not found." };
      }
      const player = room.players.find((member) => member.id === playerId);
      if (!player) {
        return { error: "Responder is not registered in this channel." };
      }
      return { room, player };
    };

    socket.on("select_role", (payload: Record<string, unknown>, ack?: unknown) => {
      const resolved = resolveMember(payload);
      if ("error" in resolved) {
        respond(ack, { ok: false, error: resolved.error });
        return;
      }
      const { room, player } = resolved;
      if (room.phase !== "lobby") {
        respond(ack, { ok: false, error: "Specialties cannot be changed after deployment." });
        return;
      }
      const roleId = payload?.roleId;
      if (!isRoleId(roleId)) {
        respond(ack, { ok: false, error: "Select a valid specialist role." });
        return;
      }
      const takenByOther = room.players.some((member) => member.id !== player.id && member.roleId === roleId);
      if (takenByOther) {
        respond(ack, { ok: false, error: "That specialty is already assigned to another responder." });
        return;
      }

      player.roleId = roleId;
      const publicRoom = toPublicRoom(room);
      respond(ack, { ok: true, room: publicRoom });
      emitRoom(io, room);
    });

    socket.on("start_operation", (payload: Record<string, unknown>, ack?: unknown) => {
      const resolved = resolveMember(payload);
      if ("error" in resolved) {
        respond(ack, { ok: false, error: resolved.error });
        return;
      }
      const { room, player } = resolved;
      if (room.phase !== "lobby") {
        respond(ack, { ok: false, error: "Operation has already begun." });
        return;
      }
      if (!player.isHost && room.hostPlayerId !== player.id) {
        respond(ack, { ok: false, error: "Only the unit lead can authorize deployment." });
        return;
      }
      const connectedCount = room.players.filter((member) => member.connected).length;
      const minimum = room.mode === "solo" ? 1 : 2;
      if (connectedCount < minimum) {
        respond(ack, { ok: false, error: `At least ${minimum} connected responder${minimum === 1 ? "" : "s"} required.` });
        return;
      }

      const rawScenario = payload?.scenarioId;
      const scenarioId: ScenarioId =
        rawScenario === "substation_intrusion" || rawScenario === "chemical_spill_blackout"
          ? rawScenario
          : "gulf_coast_cascade";

      room.phase = "active";
      room.mission = createMission(scenarioId);
      startRoomSimulationLoop(io, room.roomCode);
      const publicRoom = toPublicRoom(room);
      respond(ack, { ok: true, room: publicRoom });
      emitRoom(io, room);
    });

    socket.on("crisis_action", (payload: Record<string, unknown>, ack?: unknown) => {
      const resolved = resolveMember(payload);
      if ("error" in resolved) {
        respond(ack, { ok: false, error: resolved.error });
        return;
      }
      const { room, player } = resolved;
      if (room.phase !== "active" || !room.mission) {
        respond(ack, { ok: false, error: "No active crisis simulation in this channel." });
        return;
      }
      const actionId = typeof payload?.actionId === "string" ? payload.actionId : "";
      const requiredRole = requiredRoleForAction(actionId);
      if (!requiredRole) {
        respond(ack, { ok: false, error: "Unknown crisis action." });
        return;
      }
      if (!hasRoleAuthority(room, player, requiredRole)) {
        respond(ack, { ok: false, error: `Action restricted to the assigned ${requiredRole.toUpperCase()} specialist.` });
        return;
      }

      const choiceId = typeof payload?.choiceId === "string" ? payload.choiceId : undefined;
      const error = applyCrisisAction(room.mission, actionId, choiceId);
      if (error) {
        respond(ack, { ok: false, error });
        return;
      }

      room.mission.revision += 1;
      const publicRoom = toPublicRoom(room);
      respond(ack, { ok: true, room: publicRoom });
      emitRoom(io, room);
    });

    socket.on("sim_command", (payload: Record<string, unknown>, ack?: unknown) => {
      const resolved = resolveMember(payload);
      if ("error" in resolved) {
        respond(ack, { ok: false, error: resolved.error });
        return;
      }
      const { room, player } = resolved;
      if (room.phase !== "active" || !room.mission) {
        respond(ack, { ok: false, error: "No active simulation in this channel." });
        return;
      }

      const workstation = payload?.workstation;
      if (!isRoleId(workstation)) {
        respond(ack, { ok: false, error: "Invalid specialist workstation domain." });
        return;
      }

      if (!hasRoleAuthority(room, player, workstation)) {
        respond(ack, {
          ok: false,
          error: `ACCESS DENIED: Workstation restricted to the assigned ${workstation.toUpperCase()} specialist.`,
        });
        return;
      }

      const targetId = typeof payload?.targetId === "string" ? payload.targetId : "";
      const operation = typeof payload?.operation === "string" ? payload.operation : "";
      const params =
        payload?.params && typeof payload.params === "object"
          ? (payload.params as Record<string, unknown>)
          : {};

      const result = executeSimOperation(room.mission.simulation, {
        workstation: workstation as SimRole,
        targetId,
        operation,
        params,
      });

      syncCrisisFromSimulation(room.mission.crisis, room.mission.simulation);
      room.mission.revision += 1;

      if (isMissionComplete(room.mission.crisis)) {
        room.mission.phase = "complete";
        room.mission.score = Math.max(100, 1200 - room.mission.crisis.risk * 100);
      }

      const publicRoom = toPublicRoom(room);
      if (!result.ok) {
        emitRoom(io, room);
        respond(ack, { ok: false, error: result.message });
        return;
      }

      respond(ack, { ok: true, room: publicRoom });
      emitRoom(io, room);
    });

    for (const legacyEvent of [
      "rotate_tile",
      "repair_component",
      "configure_switch",
      "scan_node",
      "neutralize_threat",
      "set_priority",
      "deploy_emergency_power",
    ]) {
      socket.on(legacyEvent, (payload: Record<string, unknown>, ack?: unknown) => {
        const resolved = resolveMember(payload);
        if ("error" in resolved) {
          respond(ack, { ok: false, error: resolved.error });
          return;
        }
        respond(ack, { ok: true, room: toPublicRoom(resolved.room) });
      });
    }

    socket.on("leave_room", (payload: Record<string, unknown>, ack?: unknown) => {
      const resolved = resolveMember(payload);
      if ("error" in resolved) {
        respond(ack, { ok: false, error: resolved.error });
        return;
      }
      const { room, player } = resolved;
      void socket.leave(room.roomCode);
      const updated = leaveRoom(io, room.roomCode, player.id);
      if (typeof ack === "function") {
        (ack as (result: { ok: true; room: PublicRoomState | null }) => void)({ ok: true, room: updated });
      }
    });

    socket.on("disconnect", () => {
      const indexed = socketIndex.get(socket.id);
      removePlayerFromSocketIndex(socket.id);
      if (!indexed) return;
      const room = rooms.get(indexed.roomCode);
      if (!room) return;
      const player = room.players.find((member) => member.id === indexed.playerId);
      if (!player || player.socketId !== socket.id) return;
      player.connected = false;
      player.socketId = null;
      emitRoom(io, room);
    });
  });
}
