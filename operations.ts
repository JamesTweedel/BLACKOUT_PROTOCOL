import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Server as SocketServer, Socket } from "socket.io";
import {
  applyScheduledInjects,
  createInitialSimulationState,
  executeSimOperation,
  syncCrisisFromSimulation,
  tickSimulation,
  triggerInject,
  type InjectEffects,
  type InjectRecord,
  type ScenarioId,
  type SimRole,
  type SimulationState,
} from "./simulation-engine.js";

export type RoleId = "hacker" | "engineer" | "strategist" | "technician";
export type LobbyRoleId = RoleId | "controller";
export type RoomMode = "multiplayer" | "solo";
export type RoomPhase = "lobby" | "active";
export type CrisisGridStatus = "unstable" | "isolated" | "generator_online" | "stable";
export type CrisisWaterStatus = "contaminated" | "intake_isolated" | "bypass_active" | "treated" | "safe";
export type CrisisCommsStatus = "compromised" | "verified" | "contained" | "restored";
export type CrisisEvacuationStatus = "not_started" | "north_route" | "south_route" | "complete";

export interface RoleDefinition {
  id: LobbyRoleId;
  name: string;
  specialty: string;
  capability: string;
}

export interface PlayerState {
  id: string;
  name: string;
  roleId: LobbyRoleId | null;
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
  manifestVerified: boolean;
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

export type EvaluationArea =
  | "decision_making"
  | "communications"
  | "procedures"
  | "leadership"
  | "technical_skills"
  | "safety"
  | "teamwork";

export interface ActionRecord {
  seq: number;
  atSec: number;
  time: string;
  playerId: string;
  playerName: string;
  roleId: LobbyRoleId | null;
  workstation: string;
  operation: string;
  targetId: string;
  ok: boolean;
  message: string | null;
  area: EvaluationArea;
  safety: boolean;
}

export interface MilestoneRecord {
  id: string;
  label: string;
  atSec: number | null;
}

export interface PerformanceScore {
  area: EvaluationArea;
  label: string;
  score: number;
  note: string;
}

export interface IndividualReport {
  playerId: string;
  playerName: string;
  roleId: LobbyRoleId | null;
  actionsAccepted: number;
  actionsRejected: number;
  safetyInterlocks: number;
  workstationsUsed: string[];
  summary: string;
}

export interface CriticalDecisionReview {
  time: string;
  atSec: number | null;
  title: string;
  detail: string;
  outcome: "satisfactory" | "needs_improvement";
}

export interface CorrectiveAction {
  area: EvaluationArea;
  finding: string;
  action: string;
}

export interface InjectReview {
  id: string;
  time: string;
  firedAtSec: number;
  kind: "scenario" | "controller";
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  area: EvaluationArea;
  evaluationPrompt: string;
  outcome: "answered" | "unanswered";
  detail: string;
}

export interface InjectEvaluationRecord {
  id: string;
  kind: "scenario" | "controller";
  firedAtSec: number;
  time: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  area: EvaluationArea;
  evaluationPrompt: string;
}

export interface AfterActionReport {
  generatedAtSec: number;
  outcome: "complete" | "incomplete";
  elapsedSec: number;
  windowSec: number;
  overallScore: number;
  overallRating: "Effective" | "Satisfactory" | "Needs improvement" | "Unsatisfactory";
  performance: PerformanceScore[];
  individuals: IndividualReport[];
  timeline: Array<{
    time: string;
    atSec: number;
    kind: "action" | "milestone" | "inject";
    severity: "info" | "warning" | "critical";
    text: string;
  }>;
  injectReviews: InjectReview[];
  criticalDecisions: CriticalDecisionReview[];
  errors: string[];
  safetyViolations: string[];
  missedOpportunities: string[];
  correctiveActions: CorrectiveAction[];
}

export interface MissionEvaluationState {
  actions: ActionRecord[];
  milestones: MilestoneRecord[];
  injectLog: InjectEvaluationRecord[];
}

export interface MissionSnapshot {
  phase: "active" | "complete";
  scenarioId: ScenarioId;
  revision: number;
  briefing: string;
  crisis: CrisisState;
  simulation: SimulationState;
  remainingSeconds: number;
  elapsedSeconds: number;
  score: number;
  evaluation: MissionEvaluationState;
  aar: AfterActionReport | null;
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
  | { ok: true; room?: PublicRoomState; playerId?: string; reconnectToken?: string }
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
  {
    id: "controller",
    name: "Exercise Controller",
    specialty: "Instructor / Evaluator",
    capability: "Runs the exercise clock, delivers timed scenario and controller injects, and reviews the after-action report.",
  },
];

export interface ScenarioDefinition {
  id: ScenarioId;
  name: string;
  level: string;
  summary: string;
  durationMinutes: number;
}

const SCENARIOS: ScenarioDefinition[] = [
  {
    id: "gulf_coast_cascade",
    name: "Gulf Coast Cascade Failure",
    level: "Flagship exercise",
    summary:
      "Category 4 hurricane landfall. Storm surge floods coastal corridors, utility feeder EF-1 faults, the hospital runs on backup fuel, and saltwater intrudes on the raw water intake.",
    durationMinutes: 20,
  },
  {
    id: "substation_intrusion",
    name: "Substation Intrusion",
    level: "Cyber-physical",
    summary:
      "A coordinated intrusion spoofs substation telemetry, trips feeder EF-1, and corrupts turbine governor and AVR set-points while water and dispatch communications stay degraded.",
    durationMinutes: 20,
  },
  {
    id: "chemical_spill_blackout",
    name: "Chemical Spill Blackout",
    level: "Hazmat",
    summary:
      "A rail derailment ruptures a tank car of acetic acid toward the river intake while feeder EF-1 faults. Isolate the plant, switch to reservoir bypass, and evacuate.",
    durationMinutes: 20,
  },
];

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rooms = new Map<string, RoomState>();
const socketIndex = new Map<string, { roomCode: string; playerId: string }>();
const roomTimers = new Map<string, NodeJS.Timeout>();
const ROOM_FILE_VERSION = 1;
let operationDataDir: string | null = null;

function getRoomFilePath(roomCode: string): string | null {
  if (!operationDataDir) return null;
  return path.join(operationDataDir, `${roomCode}.json`);
}

function persistRoom(room: RoomState): void {
  if (!room.mission) return;
  const filePath = getRoomFilePath(room.roomCode);
  if (!filePath || !operationDataDir) return;
  try {
    fs.mkdirSync(operationDataDir, { recursive: true });
    const payload = JSON.stringify({
      version: ROOM_FILE_VERSION,
      savedAt: Date.now(),
      room: {
        ...room,
        players: room.players.map((player) => ({ ...player, socketId: null })),
      },
    });
    const tempPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, payload, { mode: 0o600 });
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    console.error(
      `[operations] Could not save exercise ${room.roomCode}:`,
      error instanceof Error ? error.message : error,
    );
  }
}

function deletePersistedRoom(roomCode: string): void {
  const filePath = getRoomFilePath(roomCode);
  if (!filePath) return;
  try {
    fs.rmSync(filePath, { force: true });
  } catch (error) {
    console.error(
      `[operations] Could not delete saved exercise ${roomCode}:`,
      error instanceof Error ? error.message : error,
    );
  }
}

function isRestorableRoom(value: unknown): value is RoomState {
  if (!value || typeof value !== "object") return false;
  const room = value as RoomState;
  if (typeof room.roomCode !== "string" || !/^[A-Z0-9]{6}$/.test(room.roomCode)) return false;
  if (room.mode !== "solo" && room.mode !== "multiplayer") return false;
  if (room.phase !== "active" || !room.mission || typeof room.mission !== "object") return false;
  if (room.mission.phase !== "active" && room.mission.phase !== "complete") return false;
  if (!room.mission.simulation || !room.mission.crisis || !room.mission.evaluation) return false;
  if (!Array.isArray(room.players) || room.players.length === 0) return false;
  return room.players.every(
    (player) => player && typeof player.id === "string" && typeof player.reconnectToken === "string",
  );
}

function loadPersistedRooms(): void {
  if (!operationDataDir) return;
  let filenames: string[];
  try {
    filenames = fs.readdirSync(operationDataDir);
  } catch {
    return;
  }
  for (const filename of filenames) {
    if (!filename.endsWith(".json")) continue;
    const filePath = path.join(operationDataDir, filename);
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
        version?: number;
        room?: unknown;
      };
      if (parsed?.version !== ROOM_FILE_VERSION || !isRestorableRoom(parsed.room)) continue;
      const room = parsed.room;
      if (`${room.roomCode}.json` !== filename) continue;
      room.players.forEach((player) => {
        player.socketId = null;
        player.connected = false;
      });
      room.mission!.simulation.paused = true;
      rooms.set(room.roomCode, room);
    } catch (error) {
      console.warn(
        `[operations] Skipped saved exercise ${filename}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
}

function stopRoomSimulationLoop(roomCode: string): void {
  const timer = roomTimers.get(roomCode);
  if (timer) {
    clearInterval(timer);
    roomTimers.delete(roomCode);
  }
}

function ensureRoomSimulationLoop(io: SocketServer, room: RoomState): void {
  if (
    room.phase === "active" &&
    room.mission &&
    room.mission.phase === "active" &&
    !roomTimers.has(room.roomCode)
  ) {
    startRoomSimulationLoop(io, room.roomCode);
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
    for (const inject of applyScheduledInjects(room.mission.simulation)) {
      recordInject(room.mission, inject);
    }
    syncCrisisFromSimulation(room.mission.crisis, room.mission.simulation);
    room.mission.elapsedSeconds = room.mission.simulation.elapsedSec;
    room.mission.remainingSeconds = Math.max(
      0,
      room.mission.simulation.maxDurationSec - room.mission.simulation.elapsedSec,
    );
    room.mission.revision += 1;

    recordMilestones(room.mission);
    let finalized = false;
    if (
      isMissionComplete(room.mission.crisis) ||
      room.mission.simulation.elapsedSec >= room.mission.simulation.maxDurationSec
    ) {
      finalizeMission(room.players, room.mission);
      finalized = true;
    }

    persistRoom(room);
    emitRoom(io, room);
    if (finalized) {
      stopRoomSimulationLoop(roomCode);
    }
  }, 1000);

  roomTimers.set(roomCode, timer);
}

export function getOperationConfig() {
  return {
    minimumPlayers: 2,
    maximumPlayers: 4,
    roomCodeLength: 6,
    roles: ROLES,
    scenarios: SCENARIOS,
  };
}

// Lightweight server status for health checks and smoke tests.
export function getOperationStatus() {
  return {
    activeRooms: rooms.size,
    activeSimulationTimers: roomTimers.size,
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

function isLobbyRoleId(value: unknown): value is LobbyRoleId {
  return isRoleId(value) || value === "controller";
}

function createMission(scenarioId: ScenarioId = "gulf_coast_cascade", durationSec?: number): MissionSnapshot {
  const simulation = createInitialSimulationState(scenarioId);
  if (typeof durationSec === "number" && Number.isFinite(durationSec)) {
    simulation.maxDurationSec = Math.max(1, Math.min(7200, Math.round(durationSec)));
  }

  const briefings: Record<ScenarioId, string> = {
    gulf_coast_cascade:
      "Category 4 storm surge has overwhelmed coastal defenses. Utility power is unstable, raw water intake is suspected of saltwater intrusion, flood telemetry shows conflicting sensor readings, and low-lying neighborhoods require coordinated evacuation.",
    substation_intrusion:
      "A coordinated cyber-physical intrusion has spoofed substation telemetry, induced a rogue breaker trip on EF-1, and corrupted turbine governor and AVR set-points while regional water and emergency comms remain degraded.",
    chemical_spill_blackout:
      "A rail derailment upstream has ruptured a tank car of acetic acid (UN 2789) and feeder EF-1 has faulted. The acid plume is moving toward the municipal water intake. Isolate the plant, switch to reservoir bypass, and evacuate vulnerable sectors. Substation telemetry integrity is unverified.",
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
    manifestVerified: false,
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
    remainingSeconds: simulation.maxDurationSec,
    elapsedSeconds: 0,
    score: 0,
    evaluation: {
      actions: [],
      milestones: [
        { id: "telemetry_authenticated", label: "Authenticate SCADA and flood telemetry", atSec: null },
        { id: "power_restored", label: "Energize critical loads from GEN-1 (hospital feeder online)", atSec: null },
        { id: "water_safe", label: "Certify potable water and open distribution header", atSec: null },
        { id: "comms_restored", label: "Synchronize dispatch repeaters on AES-256", atSec: null },
        { id: "evacuation_complete", label: "Reconcile all 49 priority evacuees at the shelter", atSec: null },
      ],
      injectLog: [],
    },
    aar: null,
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

const AREA_LABELS: Record<EvaluationArea, string> = {
  decision_making: "Decision-making",
  communications: "Communications",
  procedures: "Procedures",
  leadership: "Leadership",
  technical_skills: "Technical skills",
  safety: "Safety",
  teamwork: "Teamwork",
};

const SAFETY_PATTERNS = [
  "SAFETY INTERLOCK",
  "NFPA 70E",
  "EARTHING INTERLOCK",
  "DEAD-HEAD HIGH-PRESSURE",
  "QC QUARANTINE LOCKOUT",
  "TELEMETRY UNVERIFIED",
  "ROUTE IMPASSABLE",
];

const PROCEDURE_PATTERNS = [
  "ISOLATION INTERLOCK",
  "RELAY BLOCK",
  "CALIBRATION REJECTED",
  "DOSAGE CALCULATION",
  "FLOW BAND ERROR",
  "WRONG REAGENT",
  "LOCKOUT",
  "SYNC-CHECK",
  "OVERLOAD TRIP",
  "RESERVE VIOLATION",
  "CRITICAL LOAD MISSING",
  "SHELTER RESOURCE HOLD",
  "COMMS BLOCK",
  "SHELTER CENSUS",
  "CAPACITY SHORTFALL",
  "ROUTE ERROR",
  "HYDRAULIC LINEUP ERROR",
  "NO POWER ON 52-WTP",
  "MUST BE",
  "BEFORE",
];

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function classifyRejection(message: string | null): { area: EvaluationArea; safety: boolean } {
  if (!message) return { area: "technical_skills", safety: false };
  const upper = message.toUpperCase();
  if (upper.includes("ACCESS DENIED")) return { area: "teamwork", safety: false };
  if (SAFETY_PATTERNS.some((pattern) => upper.includes(pattern))) {
    return { area: "safety", safety: true };
  }
  if (PROCEDURE_PATTERNS.some((pattern) => upper.includes(pattern))) {
    return { area: "procedures", safety: false };
  }
  return { area: "technical_skills", safety: false };
}

function recordAction(
  mission: MissionSnapshot,
  player: Pick<PlayerState, "id" | "name" | "roleId">,
  payload: { workstation: string; targetId: string; operation: string },
  result: { ok: boolean; message?: string },
): void {
  // Exercise controllers are evaluators, not trainees. Their attempts never
  // enter the trainee evaluation log or after-action report.
  if (player.roleId === "controller") return;
  const rejection = result.ok ? null : classifyRejection(result.message ?? null);
  const atSec = mission.simulation.elapsedSec;
  mission.evaluation.actions.push({
    seq: mission.evaluation.actions.length + 1,
    atSec,
    time: formatSec(atSec),
    playerId: player.id,
    playerName: player.name,
    roleId: player.roleId,
    workstation: payload.workstation,
    operation: payload.operation,
    targetId: payload.targetId,
    ok: result.ok,
    message: result.ok ? null : (result.message ?? null),
    area: rejection?.area ?? "technical_skills",
    safety: rejection?.safety ?? false,
  });
  if (mission.evaluation.actions.length > 500) {
    mission.evaluation.actions.splice(0, mission.evaluation.actions.length - 500);
  }
}

function recordMilestones(mission: MissionSnapshot): void {
  const s = mission.simulation;
  const c = mission.crisis;
  const reached: Record<string, boolean> = {
    telemetry_authenticated: !s.cyber.telemetrySpoofActive,
    power_restored: c.hospitalPowered,
    water_safe: c.waterStatus === "safe",
    comms_restored: s.cyber.repeatersSynchronized,
    evacuation_complete: c.evacuationStatus === "complete",
  };
  for (const milestone of mission.evaluation.milestones) {
    if (milestone.atSec === null && reached[milestone.id]) {
      milestone.atSec = s.elapsedSec;
    }
  }
}

function recordInject(mission: MissionSnapshot, inject: InjectRecord): void {
  if (inject.firedAtSec === null) return;
  if (mission.evaluation.injectLog.some((entry) => entry.id === inject.id)) return;
  const time = formatSec(inject.firedAtSec);
  mission.evaluation.injectLog.push({
    id: inject.id,
    kind: inject.kind,
    firedAtSec: inject.firedAtSec,
    time,
    title: inject.title,
    message: inject.message,
    severity: inject.severity,
    area: inject.area,
    evaluationPrompt: inject.evaluationPrompt,
  });
  mission.events.unshift({
    id: randomUUID(),
    time,
    level: inject.severity,
    message: `INJECT — ${inject.title}: ${inject.message}`,
  });
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

const INJECT_AREA_VALUES: EvaluationArea[] = [
  "decision_making",
  "communications",
  "procedures",
  "leadership",
  "technical_skills",
  "safety",
  "teamwork",
];

function sanitizeInjectEffects(raw: unknown): InjectEffects {
  if (!raw || typeof raw !== "object") return {};
  const source = raw as Record<string, unknown>;
  const pick = (key: keyof InjectEffects, min: number, max: number): number | undefined => {
    const value = Number(source[key]);
    if (!Number.isFinite(value) || value === 0) return undefined;
    return Number(Math.max(min, Math.min(max, value)).toFixed(3));
  };
  const effects: InjectEffects = {};
  const flood = pick("floodStageDeltaFt", -2, 2);
  if (flood !== undefined) effects.floodStageDeltaFt = flood;
  const surge = pick("surgeRateDeltaFtPerMin", -0.1, 0.1);
  if (surge !== undefined) effects.surgeRateDeltaFtPerMin = surge;
  const turbidity = pick("waterTurbidityDeltaNtu", -20, 20);
  if (turbidity !== undefined) effects.waterTurbidityDeltaNtu = turbidity;
  const conductivity = pick("waterConductivityDeltaUs", -2000, 2000);
  if (conductivity !== undefined) effects.waterConductivityDeltaUs = conductivity;
  const chlorine = pick("waterChlorineDeltaMgL", -2, 2);
  if (chlorine !== undefined) effects.waterChlorineDeltaMgL = chlorine;
  const reported = pick("reportedConductivityDeltaUs", -1000, 1000);
  if (reported !== undefined) effects.reportedConductivityDeltaUs = reported;
  const voltage = pick("generatorVoltageDeltaPu", -0.1, 0.1);
  if (voltage !== undefined) effects.generatorVoltageDeltaPu = voltage;
  const frequency = pick("generatorFrequencyDeltaHz", -0.5, 0.5);
  if (frequency !== undefined) effects.generatorFrequencyDeltaHz = frequency;
  const pivot = pick("pivotCountdownDeltaSec", -30, 60);
  if (pivot !== undefined) effects.pivotCountdownDeltaSec = Math.round(pivot);
  const shelter = pick("shelterCapacityDelta", -100, 200);
  if (shelter !== undefined) effects.shelterCapacityDelta = Math.round(shelter);
  const fuel = pick("rescueUnitFuelDeltaPct", -25, 25);
  if (fuel !== undefined) effects.rescueUnitFuelDeltaPct = fuel;
  return effects;
}

function buildAfterActionReport(
  mission: MissionSnapshot,
  players: Array<Pick<PlayerState, "id" | "name" | "roleId">>,
): AfterActionReport {
  const actions = mission.evaluation.actions;
  const milestones = mission.evaluation.milestones;
  const accepted = actions.filter((a) => a.ok);
  const rejected = actions.filter((a) => !a.ok);
  const safetyAttempts = rejected.filter((a) => a.safety);
  const procedureErrors = rejected.filter((a) => !a.safety && a.area === "procedures");
  const accessErrors = rejected.filter((a) => a.area === "teamwork");
  const coordinationErrors = rejected.filter((a) =>
    /TELEMETRY UNVERIFIED|COMMS BLOCK|SHELTER CENSUS|MANIFEST MISMATCH|SHELTER RESOURCE HOLD/i.test(a.message ?? ""),
  );

  const injectReviews: InjectReview[] = mission.evaluation.injectLog.map((entry) => {
    const responseWindowEnd = entry.firedAtSec + 60;
    const response = accepted.find((a) => a.atSec >= entry.firedAtSec && a.atSec <= responseWindowEnd);
    return {
      id: entry.id,
      time: entry.time,
      firedAtSec: entry.firedAtSec,
      kind: entry.kind,
      title: entry.title,
      message: entry.message,
      severity: entry.severity,
      area: entry.area,
      evaluationPrompt: entry.evaluationPrompt,
      outcome: response ? "answered" : "unanswered",
      detail: response
        ? `Team action at ${response.time}: ${response.playerName} completed ${response.operation} on ${response.targetId}.`
        : "No accepted workstation action was recorded within 60 seconds of this inject.",
    };
  });
  const unansweredInjects = injectReviews.filter((review) => review.outcome === "unanswered").length;

  const objectiveIds = ["power_restored", "water_safe", "comms_restored", "evacuation_complete"];
  const reachedObjectives = milestones.filter((m) => objectiveIds.includes(m.id) && m.atSec !== null).length;
  const missingObjectives = objectiveIds.length - reachedObjectives;
  const meter = (id: string) => milestones.find((m) => m.id === id);

  const session = mission.simulation;
  const elapsedSec = session.elapsedSec;
  const windowSec = session.maxDurationSec;
  const elapsedRatio = windowSec > 0 ? elapsedSec / windowSec : 0;
  const outcome: "complete" | "incomplete" = isMissionComplete(mission.crisis) ? "complete" : "incomplete";

  const performance: PerformanceScore[] = [
    {
      area: "procedures",
      label: AREA_LABELS.procedures,
      score: clampScore(100 - procedureErrors.length * 5 - (outcome === "complete" ? 0 : 15)),
      note:
        procedureErrors.length === 0
          ? "No procedural rejections recorded."
          : `${procedureErrors.length} procedural rejection(s) recorded during the exercise.`,
    },
    {
      area: "safety",
      label: AREA_LABELS.safety,
      score: clampScore(100 - safetyAttempts.length * 12),
      note:
        safetyAttempts.length === 0
          ? "No unsafe actions were attempted."
          : `${safetyAttempts.length} unsafe or unverified action(s) were blocked by safety gates.`,
    },
    {
      area: "technical_skills",
      label: AREA_LABELS.technical_skills,
      score: clampScore(100 - rejected.length * 2 - missingObjectives * 8 - (accepted.length === 0 ? 25 : 0)),
      note: `${accepted.length} accepted field action(s); ${missingObjectives} objective(s) not reached.`,
    },
    {
      area: "decision_making",
      label: AREA_LABELS.decision_making,
      score:
        outcome === "complete"
          ? clampScore(
              100 -
                (elapsedRatio > 0.85 ? 25 : elapsedRatio > 0.65 ? 10 : 0) -
                procedureErrors.length * 2 -
                Math.min(20, unansweredInjects * 5),
            )
          : clampScore(
              55 - missingObjectives * 8 - procedureErrors.length * 2 - Math.min(20, unansweredInjects * 5),
            ),
      note:
        `${outcome === "complete" ? `All objectives secured at ${Math.round(elapsedRatio * 100)}% of the response window.` : `Response window ended with ${missingObjectives} objective(s) incomplete.`}` +
        (injectReviews.length > 0
          ? ` ${injectReviews.length - unansweredInjects}/${injectReviews.length} delivered inject(s) drew a recorded response.`
          : " No scenario or controller injects were delivered."),
    },
    {
      area: "communications",
      label: AREA_LABELS.communications,
      score: clampScore(
        (mission.crisis.manifestVerified ? 55 : 30) +
          (meter("comms_restored")?.atSec !== null ? 25 : 0) +
          (meter("telemetry_authenticated")?.atSec !== null ? 20 : 0) -
          coordinationErrors.length * 10,
      ),
      note: mission.crisis.manifestVerified
        ? "Shelter manifest was reconciled and radio network restored."
        : "Evacuation accountability was not completed over the radio network.",
    },
    {
      area: "leadership",
      label: AREA_LABELS.leadership,
      score: clampScore((outcome === "complete" ? 100 : 60) - accessErrors.length * 5 - (elapsedRatio > 0.85 ? 10 : 0)),
      note:
        accessErrors.length === 0
          ? "Command authority was respected; no workstation access violations."
          : `${accessErrors.length} out-of-role workstation attempt(s) recorded.`,
    },
    {
      area: "teamwork",
      label: AREA_LABELS.teamwork,
      score: clampScore(100 - accessErrors.length * 10 - (outcome === "complete" ? 0 : 15)),
      note:
        outcome === "complete"
          ? "Specialists coordinated across all four infrastructure domains."
          : "Cross-domain coordination did not complete all objectives.",
    },
  ];

  const overallScore = Math.round(
    performance.reduce((sum, item) => sum + item.score, 0) / performance.length,
  );
  const overallRating: AfterActionReport["overallRating"] =
    overallScore >= 90
      ? "Effective"
      : overallScore >= 75
        ? "Satisfactory"
        : overallScore >= 60
          ? "Needs improvement"
          : "Unsatisfactory";

  const individuals: IndividualReport[] = players
    .filter((player) => player.roleId !== "controller")
    .map((player) => {
    const own = actions.filter((a) => a.playerId === player.id);
    const ownAccepted = own.filter((a) => a.ok);
    const ownRejected = own.filter((a) => !a.ok);
    const ownSafety = ownRejected.filter((a) => a.safety);
    const workstationsUsed = Array.from(new Set(own.map((a) => a.workstation.toUpperCase())));
    return {
      playerId: player.id,
      playerName: player.name,
      roleId: player.roleId,
      actionsAccepted: ownAccepted.length,
      actionsRejected: ownRejected.length,
      safetyInterlocks: ownSafety.length,
      workstationsUsed,
      summary:
        own.length === 0
          ? "No workstation actions were recorded for this responder."
          : `${ownAccepted.length} accepted and ${ownRejected.length} rejected action(s), including ${ownSafety.length} blocked safety event(s).`,
    };
  });

  const timeline: AfterActionReport["timeline"] = [
    ...actions.map((a) => ({
      time: a.time,
      atSec: a.atSec,
      kind: "action" as const,
      severity: (a.ok ? "info" : a.safety ? "critical" : "warning") as "info" | "warning" | "critical",
      text: a.ok
        ? `${a.playerName} [${a.workstation.toUpperCase()}] completed ${a.operation} on ${a.targetId}.`
        : `${a.playerName} [${a.workstation.toUpperCase()}] ${a.operation} on ${a.targetId} rejected: ${a.message}`,
    })),
    ...milestones
      .filter((m) => m.atSec !== null)
      .map((m) => ({
        time: formatSec(m.atSec ?? 0),
        atSec: m.atSec ?? 0,
        kind: "milestone" as const,
        severity: "info" as const,
        text: `MILESTONE — ${m.label}.`,
      })),
    ...injectReviews.map((review) => ({
      time: review.time,
      atSec: review.firedAtSec,
      kind: "inject" as const,
      severity: review.severity,
      text: `INJECT [${review.kind.toUpperCase()}] ${review.title} — ${review.message} (evaluation area: ${AREA_LABELS[review.area]}).`,
    })),
  ].sort((a, b) => a.atSec - b.atSec);

  const criticalDecisions: CriticalDecisionReview[] = milestones.map((milestone) => {
    if (milestone.atSec === null) {
      return {
        time: "--:--",
        atSec: null,
        title: milestone.label,
        detail: "This decision point was not resolved inside the response window.",
        outcome: "needs_improvement" as const,
      };
    }
    const ratio = windowSec > 0 ? milestone.atSec / windowSec : 0;
    return {
      time: formatSec(milestone.atSec),
      atSec: milestone.atSec,
      title: milestone.label,
      detail: `Resolved at ${formatSec(milestone.atSec)} (${Math.round(ratio * 100)}% of the response window).`,
      outcome: (ratio > 0.8 ? "needs_improvement" : "satisfactory") as "satisfactory" | "needs_improvement",
    };
  });

  const errors = rejected.map(
    (a) => `[${a.time}] ${a.playerName} (${a.workstation.toUpperCase()}): ${a.operation} ${a.targetId} — ${a.message}`,
  );
  const safetyViolations = safetyAttempts.map(
    (a) => `[${a.time}] ${a.playerName} (${a.workstation.toUpperCase()}): unsafe action blocked — ${a.message}`,
  );
  const missedOpportunities = milestones
    .filter((m) => m.atSec === null)
    .map((m) => `${m.label} was not achieved before the response window ended.`);

  const correctiveActions: CorrectiveAction[] = [];
  if (safetyAttempts.length > 0) {
    correctiveActions.push({
      area: "safety",
      finding: `${safetyAttempts.length} unsafe or unverified action(s) were attempted.`,
      action: "Re-brief lockout/tagout, live-dead-live proving, water quarantine, telemetry authentication, and route-safety gates.",
    });
  }
  if (procedureErrors.length > 0) {
    correctiveActions.push({
      area: "procedures",
      finding: `${procedureErrors.length} action(s) were rejected by procedural interlocks.`,
      action: "Review the applicable specialist SOP and repeat the affected workstation procedure during the next drill.",
    });
  }
  if (missingObjectives > 0) {
    correctiveActions.push({
      area: "decision_making",
      finding: `${missingObjectives} critical objective(s) were not completed in the response window.`,
      action: "Practice cross-domain task prioritization and parallel work between the four specialist stations.",
    });
  }
  if (outcome === "complete" && elapsedRatio > 0.75) {
    correctiveActions.push({
      area: "decision_making",
      finding: "Objectives were met late in the response window.",
      action: "Reduce time spent before the first generation sync and the first telemetry quarantine.",
    });
  }
  if (accessErrors.length > 0) {
    correctiveActions.push({
      area: "teamwork",
      finding: "Responders attempted actions outside another specialist's workstation authority.",
      action: "Confirm role ownership and communicate handoffs before issuing workstation commands.",
    });
  }
  if (unansweredInjects > 0) {
    correctiveActions.push({
      area: "decision_making",
      finding: `${unansweredInjects} scenario or controller inject(s) did not draw a recorded workstation response within 60 seconds.`,
      action: "Rehearse inject recognition and response. Assign a controller liaison to confirm that each inject produces an observable action.",
    });
  }
  if (correctiveActions.length === 0) {
    correctiveActions.push({
      area: "technical_skills",
      finding: "No corrective findings were identified in this run.",
      action: "Maintain proficiency and increase scenario difficulty or add controller injects in the next exercise.",
    });
  }

  return {
    generatedAtSec: elapsedSec,
    outcome,
    elapsedSec,
    windowSec,
    overallScore,
    overallRating,
    performance,
    individuals,
    timeline,
    injectReviews,
    criticalDecisions,
    errors,
    safetyViolations,
    missedOpportunities,
    correctiveActions,
  };
}

function finalizeMission(
  players: Array<Pick<PlayerState, "id" | "name" | "roleId">>,
  mission: MissionSnapshot,
): void {
  if (mission.phase === "complete") return;
  mission.phase = "complete";
  recordMilestones(mission);
  const aar = buildAfterActionReport(mission, players);
  mission.aar = aar;
  mission.score = aar.overallScore * 10;
  mission.events.unshift({
    id: randomUUID(),
    time: formatSec(mission.simulation.elapsedSec),
    level: aar.outcome === "complete" ? "info" : "critical",
    message:
      aar.outcome === "complete"
        ? `OPERATION COMPLETE — exercise assessment: ${aar.overallRating} (${aar.overallScore}/100).`
        : `RESPONSE WINDOW EXPIRED — exercise assessment: ${aar.overallRating} (${aar.overallScore}/100).`,
  });
}


function isMissionComplete(c: CrisisState): boolean {
  return (
    c.hospitalPowered &&
    c.waterStatus === "safe" &&
    c.commsStatus === "restored" &&
    c.evacuationStatus === "complete"
  );
}

function hasRoleAuthority(room: RoomState, player: PlayerState, role: RoleId): boolean {
  // The Exercise Controller never operates specialist workstations, including
  // unassigned ones and workstations in solo rooms.
  if (player.roleId === "controller") return false;
  if (room.mode === "solo") return true;
  if (player.roleId === role) return true;
  const roleAssignedToAnyone = room.players.some((member) => member.roleId === role);
  return !roleAssignedToAnyone;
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

  // Once an exercise has started, leaving keeps the player's seat and the
  // exercise state so the player can resume from the main menu.
  if (room.mission) {
    const player = room.players[index];
    if (player?.socketId) {
      removePlayerFromSocketIndex(player.socketId);
    }
    if (player) {
      player.socketId = null;
      player.connected = false;
    }
    const anyConnected = room.players.some((member) => member.connected);
    if (!anyConnected || room.mission.phase === "complete") {
      room.mission.simulation.paused = true;
      stopRoomSimulationLoop(roomCode);
    }
    persistRoom(room);
    emitRoom(io, room);
    return toPublicRoom(room);
  }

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

export interface OperationStorageOptions {
  dataDir?: string | null;
}

export function registerOperationHandlers(
  io: SocketServer,
  options: OperationStorageOptions = {},
): void {
  operationDataDir =
    typeof options?.dataDir === "string" && options.dataDir.trim().length > 0
      ? path.resolve(options.dataDir)
      : null;
  if (operationDataDir) loadPersistedRooms();

  io.on("connection", (socket: Socket) => {
    const respond = (ack: unknown, payload: AckResult) => {
      if (typeof ack === "function") {
        (ack as (result: AckResult) => void)(payload);
      }
    };

    const bindPlayerSocket = (room: RoomState, player: PlayerState) => {
      const current = socketIndex.get(socket.id);
      if (current && (current.roomCode !== room.roomCode || current.playerId !== player.id)) {
        // This socket is switching rooms (for example, resuming a different
        // saved exercise). Disconnect the old seat, save it, and stop its timer
        // when no player remains connected.
        void socket.leave(current.roomCode);
        leaveRoom(io, current.roomCode, current.playerId);
      }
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
          ensureRoomSimulationLoop(io, room);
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
      ensureRoomSimulationLoop(io, room);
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
      if (!isLobbyRoleId(roleId)) {
        respond(ack, { ok: false, error: "Select a valid response role." });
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
      const rawDuration = payload?.durationSec;
      const durationSec =
        typeof rawDuration === "number" && Number.isFinite(rawDuration) ? rawDuration : undefined;

      room.phase = "active";
      room.mission = createMission(scenarioId, durationSec);
      startRoomSimulationLoop(io, room.roomCode);
      persistRoom(room);
      const publicRoom = toPublicRoom(room);
      respond(ack, { ok: true, room: publicRoom });
      emitRoom(io, room);
    });

    socket.on("controller_inject", (payload: Record<string, unknown>, ack?: unknown) => {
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
      if (player.roleId !== "controller") {
        respond(ack, {
          ok: false,
          error: "ACCESS DENIED: Only the assigned EXERCISE CONTROLLER can deliver injects.",
        });
        return;
      }
      if (room.mission.phase === "complete") {
        respond(ack, { ok: false, error: "The exercise has ended. Review the after-action report." });
        return;
      }

      const mission = room.mission;
      const sim = mission.simulation;
      const injectId = typeof payload?.injectId === "string" ? payload.injectId.trim() : "";
      let fired: InjectRecord | null = null;

      if (injectId) {
        fired = triggerInject(sim, injectId);
        if (!fired) {
          respond(ack, { ok: false, error: "That inject is not present or was already delivered." });
          return;
        }
      } else {
        const title = typeof payload?.title === "string" ? payload.title.trim().slice(0, 80) : "";
        const message = typeof payload?.message === "string" ? payload.message.trim().slice(0, 240) : "";
        if (title.length < 3 || message.length < 3) {
          respond(ack, { ok: false, error: "Enter an inject title and message (at least 3 characters each)." });
          return;
        }
        const rawSeverity = payload?.severity;
        const severity: InjectRecord["severity"] =
          rawSeverity === "warning" || rawSeverity === "critical" ? rawSeverity : "info";
        const rawArea = payload?.area;
        const area = INJECT_AREA_VALUES.includes(rawArea as EvaluationArea)
          ? (rawArea as EvaluationArea)
          : "decision_making";
        const evaluationPrompt =
          typeof payload?.evaluationPrompt === "string" && payload.evaluationPrompt.trim().length > 0
            ? payload.evaluationPrompt.trim().slice(0, 240)
            : "Review the team response to this inject.";
        const rawDelay = Number(payload?.delaySec ?? 0);
        const delaySec = Number.isFinite(rawDelay) ? Math.max(0, Math.min(600, Math.round(rawDelay))) : 0;
        const effects = sanitizeInjectEffects(payload?.effects);
        const controllerCount = sim.injects.filter((item) => item.kind === "controller").length;
        const inject: InjectRecord = {
          id: `controller-${controllerCount + 1}`,
          kind: "controller",
          atSec: sim.elapsedSec + delaySec,
          firedAtSec: null,
          title,
          message,
          severity,
          area,
          evaluationPrompt,
          effects,
        };
        sim.injects.push(inject);
        if (delaySec === 0) {
          fired = triggerInject(sim, inject.id);
        }
      }

      if (fired) {
        recordInject(mission, fired);
        syncCrisisFromSimulation(mission.crisis, sim);
        recordMilestones(mission);
      }
      mission.revision += 1;
      persistRoom(room);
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

      const targetId = typeof payload?.targetId === "string" ? payload.targetId : "";
      const operation = typeof payload?.operation === "string" ? payload.operation : "";

      if (!hasRoleAuthority(room, player, workstation)) {
        const controllerAttempt = player.roleId === "controller";
        const denied = controllerAttempt
          ? "ACCESS DENIED: Exercise Controller cannot operate specialist workstations or alter trainee actions."
          : `ACCESS DENIED: Workstation restricted to the assigned ${workstation.toUpperCase()} specialist.`;
        // Only trainee attempts enter the evaluation log. A controller
        // attempt is rejected without touching the mission, its action log,
        // its revision, or the trainee after-action report.
        if (!controllerAttempt && room.mission.phase === "active") {
          recordAction(room.mission, player, { workstation, targetId, operation }, { ok: false, message: denied });
          room.mission.revision += 1;
          persistRoom(room);
          emitRoom(io, room);
        }
        respond(ack, { ok: false, error: denied });
        return;
      }

      if (room.mission.phase === "complete") {
        respond(ack, { ok: false, error: "The exercise has ended. Review the after-action report." });
        return;
      }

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

      recordAction(room.mission, player, { workstation, targetId, operation }, result);
      syncCrisisFromSimulation(room.mission.crisis, room.mission.simulation);
      recordMilestones(room.mission);
      room.mission.revision += 1;

      if (isMissionComplete(room.mission.crisis)) {
        finalizeMission(room.players, room.mission);
        stopRoomSimulationLoop(room.roomCode);
      }
      persistRoom(room);

      const publicRoom = toPublicRoom(room);
      if (!result.ok) {
        emitRoom(io, room);
        respond(ack, { ok: false, error: result.message ?? "Operation rejected." });
        return;
      }

      respond(ack, { ok: true, room: publicRoom });
      emitRoom(io, room);
    });

    socket.on("discard_exercise", (payload: Record<string, unknown>, ack?: unknown) => {
      const roomCode = normalizeRoomCode(payload?.roomCode);
      const playerId = typeof payload?.playerId === "string" ? payload.playerId : "";
      const reconnectToken = typeof payload?.reconnectToken === "string" ? payload.reconnectToken : "";
      if (!roomCode || !playerId || !reconnectToken) {
        respond(ack, { ok: false, error: "Saved exercise credentials are incomplete." });
        return;
      }
      const room = rooms.get(roomCode);
      if (!room) {
        respond(ack, { ok: false, error: "Saved exercise is no longer available." });
        return;
      }
      const player = room.players.find(
        (member) => member.id === playerId && member.reconnectToken === reconnectToken,
      );
      if (!player) {
        respond(ack, { ok: false, error: "Saved exercise credentials could not be verified." });
        return;
      }

      if (!room.mission) {
        leaveRoom(io, room.roomCode, playerId);
        respond(ack, { ok: true });
        return;
      }

      if (player.socketId) {
        const playerSocket = io.sockets.sockets.get(player.socketId);
        if (playerSocket) void playerSocket.leave(room.roomCode);
        removePlayerFromSocketIndex(player.socketId);
      }
      const index = room.players.findIndex((member) => member.id === playerId);
      if (index !== -1) room.players.splice(index, 1);

      if (room.players.length === 0) {
        stopRoomSimulationLoop(room.roomCode);
        rooms.delete(room.roomCode);
        deletePersistedRoom(room.roomCode);
        respond(ack, { ok: true });
        return;
      }

      if (room.hostPlayerId === playerId || !room.players.some((member) => member.isHost)) {
        const nextHost = room.players.find((member) => member.connected) ?? room.players[0];
        room.hostPlayerId = nextHost.id;
        room.players.forEach((member) => {
          member.isHost = member.id === nextHost.id;
        });
      }
      const anyConnected = room.players.some((member) => member.connected);
      if (!anyConnected || room.mission.phase === "complete") {
        room.mission.simulation.paused = true;
        stopRoomSimulationLoop(room.roomCode);
      }
      persistRoom(room);
      emitRoom(io, room);
      respond(ack, { ok: true, room: toPublicRoom(room) });
    });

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
      if (room.mission) {
        const anyConnected = room.players.some((member) => member.connected);
        if (!anyConnected || room.mission.phase === "complete") {
          room.mission.simulation.paused = true;
          stopRoomSimulationLoop(room.roomCode);
        }
        persistRoom(room);
      }
      emitRoom(io, room);
    });
  });
}
