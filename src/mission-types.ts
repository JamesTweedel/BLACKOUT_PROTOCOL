import type { InjectRecord, RoleId, ScenarioId, SimulationState } from '../simulation-engine';

export type { InjectRecord, RoleId, ScenarioId, SimulationState };

export type LobbyRoleId = RoleId | 'controller';

export type OperationRole = {
  id: LobbyRoleId;
  name: string;
  specialty: string;
  capability: string;
};

export type ScenarioDefinition = {
  id: ScenarioId;
  name: string;
  level: string;
  summary: string;
  durationMinutes: number;
};

export type CrisisLogEntry = {
  turn: number;
  level: 'info' | 'warning' | 'critical';
  text: string;
};

export type CrisisState = {
  turn: number;
  deadline: number;
  floodLevel: number;
  hospitalFuelHours: number;
  risk: number;
  gridStatus: 'unstable' | 'isolated' | 'generator_online' | 'stable';
  loadPlan: 'none' | 'all_facilities' | 'critical_services' | 'hospital_only';
  hospitalPowered: boolean;
  waterStatus: 'contaminated' | 'intake_isolated' | 'bypass_active' | 'treated' | 'safe';
  intakeInspected: boolean;
  bypassActive: boolean;
  treatmentApplied: boolean;
  waterTested: boolean;
  commsStatus: 'compromised' | 'verified' | 'contained' | 'restored';
  telemetryVerified: boolean;
  intrusionContained: boolean;
  evacuationStatus: 'not_started' | 'north_route' | 'south_route' | 'complete';
  boatsDeployed: boolean;
  resources: {
    generatorFuel: number;
    treatmentKits: number;
    rescueBoats: number;
  };
  log: CrisisLogEntry[];
};

export type MissionEvent = {
  id: string;
  time: string;
  level: 'info' | 'warning' | 'critical';
  message: string;
};

export type MissionSnapshot = {
  phase: 'active' | 'complete';
  scenarioId: ScenarioId;
  revision: number;
  briefing: string;
  crisis: CrisisState;
  simulation: SimulationState;
  remainingSeconds: number;
  elapsedSeconds: number;
  score: number;
  evaluation: {
    actions: ActionRecord[];
    milestones: Array<{ id: string; label: string; atSec: number | null }>;
    injectLog: InjectEvaluationRecord[];
  };
  aar: AfterActionReport | null;
  events: MissionEvent[];
};

export type PlayerState = {
  id: string;
  name: string;
  roleId: LobbyRoleId | null;
  connected: boolean;
  isHost: boolean;
};

export type RoomState = {
  roomCode: string;
  capacity: number;
  mode: 'multiplayer' | 'solo';
  phase: 'lobby' | 'active';
  hostPlayerId: string;
  players: PlayerState[];
  mission: MissionSnapshot | null;
};

export type EvaluationArea =
  | 'decision_making'
  | 'communications'
  | 'procedures'
  | 'leadership'
  | 'technical_skills'
  | 'safety'
  | 'teamwork';

export type ActionRecord = {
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
};

export type InjectEvaluationRecord = {
  id: string;
  kind: 'scenario' | 'controller';
  firedAtSec: number;
  time: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  area: EvaluationArea;
  evaluationPrompt: string;
};

export type InjectReview = InjectEvaluationRecord & {
  outcome: 'answered' | 'unanswered';
  detail: string;
};

export type AfterActionReport = {
  generatedAtSec: number;
  outcome: 'complete' | 'incomplete';
  elapsedSec: number;
  windowSec: number;
  overallScore: number;
  overallRating: 'Effective' | 'Satisfactory' | 'Needs improvement' | 'Unsatisfactory';
  performance: Array<{ area: EvaluationArea; label: string; score: number; note: string }>;
  individuals: Array<{
    playerId: string;
    playerName: string;
    roleId: LobbyRoleId | null;
    actionsAccepted: number;
    actionsRejected: number;
    safetyInterlocks: number;
    workstationsUsed: string[];
    summary: string;
  }>;
  timeline: Array<{
    time: string;
    atSec: number;
    kind: 'action' | 'milestone' | 'inject';
    severity: 'info' | 'warning' | 'critical';
    text: string;
  }>;
  injectReviews: InjectReview[];
  criticalDecisions: Array<{
    time: string;
    atSec: number | null;
    title: string;
    detail: string;
    outcome: 'satisfactory' | 'needs_improvement';
  }>;
  errors: string[];
  safetyViolations: string[];
  missedOpportunities: string[];
  correctiveActions: Array<{ area: EvaluationArea; finding: string; action: string }>;
};

export type OperationConfig = {
  minimumPlayers: number;
  maximumPlayers: number;
  roomCodeLength: number;
  roles: OperationRole[];
  scenarios: ScenarioDefinition[];
};
