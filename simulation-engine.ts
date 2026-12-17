export type RoleId = 'hacker' | 'engineer' | 'strategist' | 'technician';
export type SimRole = RoleId;
export type ScenarioId = 'gulf_coast_cascade' | 'substation_intrusion' | 'chemical_spill_blackout';

export type BreakerId =
  | '52-EF1'
  | '52-BT1'
  | '52-G1'
  | '52-HOSP'
  | '52-WTP'
  | '52-COMM'
  | '52-SH';

export interface BreakerState {
  id: BreakerId;
  label: string;
  bus: 'UTILITY_IN' | 'MAIN_BUS_A' | 'MAIN_BUS_B';
  closed: boolean;
  faulted: boolean;
  faultCode: string | null;
  relayTarget: string | null;
  loadMW: number;
  currentAmps: number;
  lockoutRemainingSec: number;
}

export interface GeneratorState {
  id: 'GEN-1';
  running: boolean;
  governorRpm: number;
  frequencyHz: number;
  voltagePu: number;
  phaseAngleDeg: number;
  slipHz: number;
  outputMW: number;
  outputMVAR: number;
  capacityMW: number;
}

export interface PowerSubsystemState {
  busEnergized: boolean;
  busVoltageKV: number;
  busFrequencyHz: number;
  totalLoadMW: number;
  totalLoadMVAR: number;
  spinningReserveMW: number;
  disconnectorOpen: boolean;
  lotoApplied: boolean;
  meterProvedBefore: boolean;
  meterProvedAfter: boolean;
  phaseReadingsVac: Partial<Record<'A' | 'B' | 'C', number>>;
  earthSwitchClosed: boolean;
  loadSheetLocked: boolean;
  breakers: Record<BreakerId, BreakerState>;
  generator: GeneratorState;
}

export interface ValveState {
  id: 'XV-101' | 'XV-202' | 'XV-305';
  label: string;
  open: boolean;
  lockedOut: boolean;
}

export interface PumpState {
  id: 'P-204';
  label: string;
  running: boolean;
  targetFlowIndex: number;
  actualRpm: number;
  flowGpm: number;
  dischargePsi: number;
  highPressureTrip: boolean;
}

export interface WaterSampleRecord {
  id: string;
  source: 'RAW_INTAKE' | 'CLEARWELL';
  timestampSec: number;
  conductivityUs: number;
  turbidityNtu: number;
  chlorineMgL: number;
  ph: number;
  verifiedByTech: boolean;
}

export interface WaterSubsystemState {
  powered: boolean;
  reportedRawConductivityUs: number;
  trueRawConductivityUs: number;
  trueTurbidityNtu: number;
  trueChlorineMgL: number;
  truePh: number;
  basinLevelPct: number;
  bypassFlowVerified: boolean;
  chemicalType: 'none' | 'alum' | 'hypochlorite';
  chemicalDoseLbs: number;
  targetChlorineMgL: number;
  targetTurbidityNtu: number;
  custodyRecord: {
    sampleId: string;
    sealNumber: string;
    logged: boolean;
  };
  calibration: {
    conductivityCalibrated: boolean;
    turbidityCalibrated: boolean;
    phCalibrated: boolean;
    allCalibrated: boolean;
  };
  postAssays: {
    turbidityRun: boolean;
    conductivityRun: boolean;
    residualRun: boolean;
  };
  releaseAuthorized: boolean;
  valves: Record<'XV-101' | 'XV-202' | 'XV-305', ValveState>;
  pumps: Record<'P-204', PumpState>;
  samples: WaterSampleRecord[];
}

export interface PacketCaptureEntry {
  timestampSec: number;
  srcIp: string;
  dstIp: string;
  protocol: 'UDP' | 'TCP';
  dstPort: number;
  targetDevice: string;
  spoofedField: string;
  hexPayload: string;
  blocked: boolean;
}

export interface CyberSubsystemState {
  telemetrySpoofActive: boolean;
  secondaryPivotActive: boolean;
  pivotCountdownSec: number;
  edgeRelayCompromised: boolean;
  firewallRuleStaged: boolean;
  firewallRuleApplied: boolean;
  blockedSourceIp: string | null;
  blockedPort: number | null;
  blockedProtocol: 'UDP' | 'TCP' | null;
  repeaterR1Channel: number;
  repeaterR2Channel: number;
  cipherSuite: 'CLEAR' | 'DES-OFB' | 'AES-256';
  preSharedKey: string;
  repeatersSynchronized: boolean;
  livePacketFeed: PacketCaptureEntry[];
}

export interface RescueUnitState {
  id: 'UNIT-ALPHA' | 'UNIT-BRAVO';
  label: string;
  status: 'STAGED' | 'EN_ROUTE' | 'ON_SCENE' | 'RETURNING';
  assignedFacilityId: string | null;
  routeId: 'NORTH_RIDGE' | 'SOUTH_UNDERPASS' | null;
  etaSec: number;
  totalLegSec: number;
  lat: number;
  lon: number;
  fuelPct: number;
  patientsLoaded: number;
  capacity: number;
}

export interface SectorHydrologyState {
  id: 'NORTH_RIDGE' | 'SOUTH_UNDERPASS';
  label: string;
  floodDepthFt: number;
  roadPassable: boolean;
  evacueesRemaining: number;
}

export interface RadioTrafficEntry {
  time: string;
  callsign: string;
  message: string;
}

export interface CommandSubsystemState {
  floodStageFt: number;
  surgeRateFtPerMin: number;
  shelterCapacityTotal: number;
  shelterOccupancy: number;
  reconciledEvacuees: number;
  manifestVerified: boolean;
  units: Record<'UNIT-ALPHA' | 'UNIT-BRAVO', RescueUnitState>;
  sectors: Record<'NORTH_RIDGE' | 'SOUTH_UNDERPASS', SectorHydrologyState>;
  radioLog: RadioTrafficEntry[];
}

export type InjectArea =
  | 'decision_making'
  | 'communications'
  | 'procedures'
  | 'leadership'
  | 'technical_skills'
  | 'safety'
  | 'teamwork';

export interface InjectEffects {
  floodStageDeltaFt?: number;
  surgeRateDeltaFtPerMin?: number;
  waterTurbidityDeltaNtu?: number;
  waterConductivityDeltaUs?: number;
  waterChlorineDeltaMgL?: number;
  reportedConductivityDeltaUs?: number;
  generatorVoltageDeltaPu?: number;
  generatorFrequencyDeltaHz?: number;
  pivotCountdownDeltaSec?: number;
  shelterCapacityDelta?: number;
  rescueUnitFuelDeltaPct?: number;
}

export interface InjectRecord {
  id: string;
  kind: 'scenario' | 'controller';
  atSec: number;
  firedAtSec: number | null;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  area: InjectArea;
  evaluationPrompt: string;
  effects: InjectEffects;
}

export interface SimulationState {
  scenarioId: ScenarioId;
  paused: boolean;
  tickCount: number;
  elapsedSec: number;
  maxDurationSec: number;
  power: PowerSubsystemState;
  water: WaterSubsystemState;
  cyber: CyberSubsystemState;
  command: CommandSubsystemState;
  injects: InjectRecord[];
}

const WAYPOINTS: Record<string, { lat: number; lon: number }> = {
  STAGING: { lat: 29.7412, lon: -91.2184 },
  DIALYSIS_CLINIC: { lat: 29.7348, lon: -91.2091 },
  CARE_HOME: { lat: 29.7395, lon: -91.1982 },
  RESIDENTIAL_ZONE: { lat: 29.7311, lon: -91.2045 },
  NORTH_RIDGE_SHELTER: { lat: 29.7544, lon: -91.1912 },
};

const FACILITY_EVACUEES: Record<string, number> = {
  DIALYSIS_CLINIC: 18,
  CARE_HOME: 31,
  RESIDENTIAL_ZONE: 25,
};

const FACILITY_LABELS: Record<string, string> = {
  DIALYSIS_CLINIC: 'Dialysis Clinic',
  CARE_HOME: 'Bayou Oaks Care Home',
  RESIDENTIAL_ZONE: 'Coastal Residential Zone',
};

// High-water rescue units can ford about 2.5 ft of moving water.
const HIGH_WATER_FORD_LIMIT_FT = 2.5;
const ROUTE_HYDROLOGY = {
  NORTH_RIDGE: { offsetFt: -2.2, maxPassableFt: HIGH_WATER_FORD_LIMIT_FT },
  SOUTH_UNDERPASS: { offsetFt: 1.6, maxPassableFt: HIGH_WATER_FORD_LIMIT_FT },
} as const;

// Road flood depth follows the coastal surge stage with a fixed local elevation
// offset for each corridor.
function refreshSectorHydrology(command: CommandSubsystemState): void {
  (Object.keys(ROUTE_HYDROLOGY) as Array<keyof typeof ROUTE_HYDROLOGY>).forEach((id) => {
    const sector = command.sectors[id];
    const rule = ROUTE_HYDROLOGY[id];
    sector.floodDepthFt = Number(Math.max(0, command.floodStageFt + rule.offsetFt).toFixed(2));
    sector.roadPassable = sector.floodDepthFt <= rule.maxPassableFt;
  });
}

// DNP3 data-link CRC (CRC-16/DNP, reflected polynomial 0xA6BC).
function dnp3Crc(bytes: number[]): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xa6bc : crc >>> 1;
    }
  }
  return ~crc & 0xffff;
}

function toHexBytes(bytes: number[]): string {
  return bytes.map((byte) => (byte & 0xff).toString(16).padStart(2, '0')).join(' ');
}

// DNP3/TCP read response with valid link and data CRCs: outstation 2 to master 1,
// transport + application response (all station IIN), Group 30 Variation 3
// (32-bit analog input without flags), 8-bit start/stop qualifier, point 7.
function buildDnp3AnalogFrame(valueUs: number): string {
  const link = [0xc4, 0x01, 0x00, 0x02, 0x00];
  const linkCrc = dnp3Crc(link);
  const data = [
    0xc0, 0xc1, 0x81, 0x00, 0x00,
    0x1e, 0x03, 0x00, 0x07, 0x07,
    valueUs & 0xff, (valueUs >>> 8) & 0xff, (valueUs >>> 16) & 0xff, (valueUs >>> 24) & 0xff,
  ];
  const dataCrc = dnp3Crc(data);
  return toHexBytes([
    0x05, 0x64, 0x13,
    ...link, linkCrc & 0xff, (linkCrc >>> 8) & 0xff,
    ...data, dataCrc & 0xff, (dataCrc >>> 8) & 0xff,
  ]);
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildScenarioInjects(scenarioId: ScenarioId): InjectRecord[] {
  if (scenarioId === 'substation_intrusion') {
    return [
      {
        id: 'inject-second-pivot',
        kind: 'scenario',
        atSec: 15,
        firedAtSec: null,
        title: 'Attacker second pivot attempt',
        message: 'IDS reports a second DNP3/TCP pivot attempt from 198.51.100.24 on port 20000. Telemetry replay is holding. Contain edge-relay-02 now.',
        severity: 'critical',
        area: 'technical_skills',
        evaluationPrompt: 'Did the Cybersecurity Analyst quarantine edge-relay-02 and stage the scoped IOC rule before the pivot timer expired?',
        effects: { pivotCountdownDeltaSec: 12, reportedConductivityDeltaUs: -120 },
      },
      {
        id: 'inject-avr-drift',
        kind: 'scenario',
        atSec: 40,
        firedAtSec: null,
        title: 'Voltage regulator set-point drift',
        message: 'GEN-1 automatic voltage regulator and governor set-points are drifting after the intrusion. Re-trim before paralleling.',
        severity: 'warning',
        area: 'technical_skills',
        evaluationPrompt: 'Did the Power Systems Engineer re-trim voltage and frequency into the ANSI 25 sync window before closing 52-G1?',
        effects: { generatorVoltageDeltaPu: -0.05, generatorFrequencyDeltaHz: -0.06 },
      },
      {
        id: 'inject-historian-replay',
        kind: 'scenario',
        atSec: 65,
        firedAtSec: null,
        title: 'SCADA historian replay burst',
        message: 'Historian reports repeated analog values on the raw-water channel. Treat SCADA readings as unverified until the network is contained.',
        severity: 'warning',
        area: 'procedures',
        evaluationPrompt: 'Did the team verify readings against the physical lab bench instead of trusting SCADA alone?',
        effects: { reportedConductivityDeltaUs: -200, pivotCountdownDeltaSec: 10 },
      },
    ];
  }
  if (scenarioId === 'chemical_spill_blackout') {
    return [
      {
        id: 'inject-plume-intake',
        kind: 'scenario',
        atSec: 18,
        firedAtSec: null,
        title: 'Acid plume crosses secondary intake',
        message: 'Downstream grab sample shows the acetic acid plume has reached the secondary river intake. Raw-water conductivity and turbidity are rising. Confirm the plant is on reservoir bypass.',
        severity: 'critical',
        area: 'procedures',
        evaluationPrompt: 'Did the Water Quality Technician isolate the raw intake and confirm the bypass loop before dosing?',
        effects: { waterTurbidityDeltaNtu: 6, waterConductivityDeltaUs: 400 },
      },
      {
        id: 'inject-pond-overflow',
        kind: 'scenario',
        atSec: 42,
        firedAtSec: null,
        title: 'Retention pond overflow',
        message: 'Hazmat containment pond is overtopping into the north drainage channel. Street flooding is rising near the evacuation corridor.',
        severity: 'warning',
        area: 'safety',
        evaluationPrompt: 'Did Incident Command re-check route passability and keep units out of flooded corridors?',
        effects: { floodStageDeltaFt: 0.4, surgeRateDeltaFtPerMin: 0.01 },
      },
      {
        id: 'inject-reagent-delay',
        kind: 'scenario',
        atSec: 68,
        firedAtSec: null,
        title: 'Disinfection reagent delivery delayed',
        message: 'Final hypochlorite delivery is delayed. Conserve the on-hand chlorine batch and confirm residual targets.',
        severity: 'warning',
        area: 'procedures',
        evaluationPrompt: 'Did the treatment team confirm chlorine residual assays before signing the release record?',
        effects: { waterChlorineDeltaMgL: -0.15 },
      },
    ];
  }
  return [
    {
      id: 'inject-surge-update',
      kind: 'scenario',
      atSec: 20,
      firedAtSec: null,
      title: 'NOAA surge gauge update',
      message: 'Storm surge is running higher than forecast. Coastal road flooding is increasing. Confirm your evacuation corridor against the updated stage.',
      severity: 'warning',
      area: 'decision_making',
      evaluationPrompt: 'Did Incident Command re-check corridor passability and keep field units off the flooded South Harbor Underpass?',
      effects: { floodStageDeltaFt: 0.35, surgeRateDeltaFtPerMin: 0.01 },
    },
    {
      id: 'inject-secondary-road',
      kind: 'scenario',
      atSec: 45,
      firedAtSec: null,
      title: 'Secondary access road flooding',
      message: 'Debris and surge water are crossing the secondary access road. Re-verify route status before moving rescue units.',
      severity: 'warning',
      area: 'safety',
      evaluationPrompt: 'Did the team verify road passability before dispatching or returning rescue units?',
      effects: { floodStageDeltaFt: 0.25, rescueUnitFuelDeltaPct: -4 },
    },
    {
      id: 'inject-clearwell-plume',
      kind: 'scenario',
      atSec: 70,
      firedAtSec: null,
      title: 'Saltwater plume reaches clearwell',
      message: 'A secondary saltwater plume has reached the clearwell intake. Re-check turbidity and chlorine residual before releasing water.',
      severity: 'critical',
      area: 'procedures',
      evaluationPrompt: 'Did the Water Quality Technician re-check clearwell assays and release conditions before opening the distribution header?',
      effects: { waterTurbidityDeltaNtu: 2.5, waterChlorineDeltaMgL: -0.2 },
    },
  ];
}

export function createInitialSimulationState(
  scenarioId: ScenarioId = 'gulf_coast_cascade',
): SimulationState {
  const breakers: Record<BreakerId, BreakerState> = {
    '52-EF1': {
      id: '52-EF1',
      label: 'Utility Incoming Feeder EF-1',
      bus: 'UTILITY_IN',
      closed: true,
      faulted: true,
      faultCode: 'ANSI 51G PHASE-C GROUND FAULT',
      relayTarget: '51G TRIP LOCK',
      loadMW: 0,
      currentAmps: 0,
      lockoutRemainingSec: 0,
    },
    '52-BT1': {
      id: '52-BT1',
      label: 'Main Bus Tie Breaker',
      bus: 'MAIN_BUS_B',
      closed: true,
      faulted: false,
      faultCode: null,
      relayTarget: null,
      loadMW: 0,
      currentAmps: 0,
      lockoutRemainingSec: 0,
    },
    '52-G1': {
      id: '52-G1',
      label: 'Gas Turbine Generator Breaker',
      bus: 'MAIN_BUS_A',
      closed: false,
      faulted: false,
      faultCode: null,
      relayTarget: null,
      loadMW: 0,
      currentAmps: 0,
      lockoutRemainingSec: 0,
    },
    '52-HOSP': {
      id: '52-HOSP',
      label: 'Feeder 1: District Hospital',
      bus: 'MAIN_BUS_A',
      closed: false,
      faulted: false,
      faultCode: null,
      relayTarget: null,
      loadMW: 8,
      currentAmps: 0,
      lockoutRemainingSec: 0,
    },
    '52-WTP': {
      id: '52-WTP',
      label: 'Feeder 2: Water Treatment Plant',
      bus: 'MAIN_BUS_A',
      closed: false,
      faulted: false,
      faultCode: null,
      relayTarget: null,
      loadMW: 5,
      currentAmps: 0,
      lockoutRemainingSec: 0,
    },
    '52-COMM': {
      id: '52-COMM',
      label: 'Feeder 3: Emergency Dispatch Radio',
      bus: 'MAIN_BUS_A',
      closed: false,
      faulted: false,
      faultCode: null,
      relayTarget: null,
      loadMW: 2,
      currentAmps: 0,
      lockoutRemainingSec: 0,
    },
    '52-SH': {
      id: '52-SH',
      label: 'Feeder 4: Industrial South Harbor',
      bus: 'MAIN_BUS_A',
      closed: true,
      faulted: false,
      faultCode: null,
      relayTarget: null,
      loadMW: 7,
      currentAmps: 0,
      lockoutRemainingSec: 0,
    },
  };

  const sim: SimulationState = {
    scenarioId,
    paused: false,
    tickCount: 0,
    elapsedSec: 0,
    maxDurationSec: 1200,
    injects: buildScenarioInjects(scenarioId),
    power: {
      busEnergized: false,
      busVoltageKV: 0,
      busFrequencyHz: 0,
      totalLoadMW: 0,
      totalLoadMVAR: 0,
      spinningReserveMW: 0,
      disconnectorOpen: false,
      lotoApplied: false,
      meterProvedBefore: false,
      meterProvedAfter: false,
      phaseReadingsVac: {},
      earthSwitchClosed: false,
      loadSheetLocked: false,
      breakers,
      generator: {
        id: 'GEN-1',
        running: false,
        governorRpm: 0,
        frequencyHz: 59.4,
        voltagePu: 0.94,
        phaseAngleDeg: 42,
        slipHz: -0.6,
        outputMW: 0,
        outputMVAR: 0,
        capacityMW: 18,
      },
    },
    water: {
      powered: false,
      reportedRawConductivityUs: 438,
      trueRawConductivityUs: 8900,
      trueTurbidityNtu: 13.0,
      trueChlorineMgL: 0.1,
      truePh: 6.4,
      basinLevelPct: 58,
      bypassFlowVerified: false,
      chemicalType: 'none',
      chemicalDoseLbs: 0,
      targetChlorineMgL: 0.1,
      targetTurbidityNtu: 13.0,
      custodyRecord: {
        sampleId: '',
        sealNumber: '',
        logged: false,
      },
      calibration: {
        conductivityCalibrated: false,
        turbidityCalibrated: false,
        phCalibrated: false,
        allCalibrated: false,
      },
      postAssays: {
        turbidityRun: false,
        conductivityRun: false,
        residualRun: false,
      },
      releaseAuthorized: false,
      valves: {
        'XV-101': { id: 'XV-101', label: 'Raw Intake Isolation Valve', open: true, lockedOut: false },
        'XV-202': { id: 'XV-202', label: 'Emergency Reservoir Bypass Valve', open: false, lockedOut: false },
        'XV-305': { id: 'XV-305', label: 'Municipal Distribution Header', open: false, lockedOut: true },
      },
      pumps: {
        'P-204': {
          id: 'P-204',
          label: 'Transfer Pump P-204',
          running: false,
          targetFlowIndex: 0,
          actualRpm: 0,
          flowGpm: 0,
          dischargePsi: 0,
          highPressureTrip: false,
        },
      },
      samples: [],
    },
    cyber: {
      telemetrySpoofActive: true,
      secondaryPivotActive: false,
      pivotCountdownSec: 0,
      edgeRelayCompromised: true,
      firewallRuleStaged: false,
      firewallRuleApplied: false,
      blockedSourceIp: null,
      blockedPort: null,
      blockedProtocol: null,
      repeaterR1Channel: 7,
      repeaterR2Channel: 3,
      cipherSuite: 'DES-OFB',
      preSharedKey: 'DEFAULT_00',
      repeatersSynchronized: false,
      livePacketFeed: [
        {
          timestampSec: 0,
          srcIp: '198.51.100.24',
          dstIp: '10.24.8.12',
          protocol: 'TCP',
          dstPort: 20000,
          targetDevice: 'edge-relay-02',
          spoofedField: 'AnalogInput 7 = 438 uS/cm (DNP3 REPLAY_SEQ_DUP)',
          // DNP3/TCP read response for analog input point 7 (438 uS/cm)
          hexPayload: buildDnp3AnalogFrame(438),
          blocked: false,
        },
      ],
    },
    command: {
      floodStageFt: 2.8,
      surgeRateFtPerMin: 0.08,
      shelterCapacityTotal: 140,
      shelterOccupancy: 42,
      reconciledEvacuees: 0,
      manifestVerified: false,
      units: {
        'UNIT-ALPHA': {
          id: 'UNIT-ALPHA',
          label: 'High-Water Rescue Alpha',
          status: 'STAGED',
          assignedFacilityId: null,
          routeId: null,
          etaSec: 0,
          totalLegSec: 12,
          lat: WAYPOINTS.STAGING.lat,
          lon: WAYPOINTS.STAGING.lon,
          fuelPct: 94,
          patientsLoaded: 0,
          capacity: 24,
        },
        'UNIT-BRAVO': {
          id: 'UNIT-BRAVO',
          label: 'High-Water Rescue Bravo',
          status: 'STAGED',
          assignedFacilityId: null,
          routeId: null,
          etaSec: 0,
          totalLegSec: 12,
          lat: WAYPOINTS.STAGING.lat,
          lon: WAYPOINTS.STAGING.lon,
          fuelPct: 91,
          patientsLoaded: 0,
          capacity: 36,
        },
      },
      sectors: {
        NORTH_RIDGE: {
          id: 'NORTH_RIDGE',
          label: 'North Ridge Causeway',
          floodDepthFt: 0.6,
          roadPassable: true,
          evacueesRemaining: 49,
        },
        SOUTH_UNDERPASS: {
          id: 'SOUTH_UNDERPASS',
          label: 'South Harbor Underpass',
          floodDepthFt: 4.4,
          roadPassable: false,
          evacueesRemaining: 0,
        },
      },
      radioLog: [
        {
          time: '00:00',
          callsign: 'EOC-NET',
          message: 'All field units staged at Parish Depot. Awaiting corridor clearance & telemetry verification.',
        },
      ],
    },
  };

  // Scenario profiles alter the live incident conditions, not just the briefing.
  // Specialist procedures remain available, but each operation starts with a
  // different diagnostic picture and urgency profile.
  if (scenarioId === 'substation_intrusion') {
    sim.power.generator.frequencyHz = 59.1;
    sim.power.generator.voltagePu = 0.88;
    sim.power.generator.phaseAngleDeg = 76;
    sim.power.generator.slipHz = -0.9;
    sim.cyber.pivotCountdownSec = 24;
    sim.command.floodStageFt = 1.9;
    sim.command.surgeRateFtPerMin = 0.03;
    sim.water.trueRawConductivityUs = 1450;
    sim.water.trueTurbidityNtu = 8.5;
    sim.water.truePh = 6.8;
  } else if (scenarioId === 'chemical_spill_blackout') {
    sim.power.generator.frequencyHz = 58.9;
    sim.power.generator.voltagePu = 0.91;
    sim.power.generator.phaseAngleDeg = 58;
    sim.power.generator.slipHz = -1.1;
    sim.cyber.pivotCountdownSec = 42;
    sim.water.trueRawConductivityUs = 3200;
    sim.water.trueTurbidityNtu = 46.0;
    sim.water.trueChlorineMgL = 0.0;
    sim.water.truePh = 5.2;
    sim.water.basinLevelPct = 43;
    sim.command.floodStageFt = 2.2;
    sim.command.surgeRateFtPerMin = 0.05;
  }

  refreshSectorHydrology(sim.command);
  return sim;
}

function computeArmedFeederLoadMW(power: PowerSubsystemState): number {
  const feederIds: BreakerId[] = ['52-HOSP', '52-WTP', '52-COMM', '52-SH'];
  return feederIds.reduce((sum, id) => sum + (power.breakers[id].closed ? power.breakers[id].loadMW : 0), 0);
}

function updateFeederCurrents(power: PowerSubsystemState): void {
  const feederIds: BreakerId[] = ['52-HOSP', '52-WTP', '52-COMM', '52-SH'];
  for (const id of feederIds) {
    const brk = power.breakers[id];
    if (power.busEnergized && brk.closed) {
      brk.currentAmps = Math.round((brk.loadMW * 1000) / (1.732 * 13.8 * 0.9));
    } else {
      brk.currentAmps = 0;
    }
  }
}

export function executeSimOperation(
  sim: SimulationState,
  payload: {
    workstation: SimRole;
    targetId: string;
    operation: string;
    params?: Record<string, unknown>;
  },
): { ok: boolean; message?: string } {
  const { workstation, targetId, operation } = payload;
  const params = payload.params ?? {};

  if (workstation === 'engineer') {
    const p = sim.power;
    const gen = p.generator;

    if (operation === 'OPEN_BREAKER') {
      const brk = p.breakers[targetId as BreakerId];
      if (!brk) return { ok: false, message: `Unknown breaker ${targetId}.` };
      if (!brk.closed) return { ok: false, message: `${brk.id} is already open.` };
      if (targetId === '52-EF1' && brk.faulted) {
        brk.faulted = false;
        brk.faultCode = null;
        brk.relayTarget = '51G CLEARED';
      }
      brk.closed = false;
      if (targetId === '52-G1') {
        p.busEnergized = false;
        p.busVoltageKV = 0;
        p.busFrequencyHz = 0;
        p.totalLoadMW = 0;
        p.totalLoadMVAR = 0;
        gen.outputMW = 0;
        gen.outputMVAR = 0;
        p.spinningReserveMW = 0;
      }
      updateFeederCurrents(p);
      return { ok: true };
    }

    if (operation === 'TOGGLE_DISCONNECTOR') {
      if (p.breakers['52-EF1'].closed) {
        return { ok: false, message: 'INTERLOCK BLOCK: Cannot rack out isolator DS-EF1 while 52-EF1 is closed under load.' };
      }
      if (p.lotoApplied) {
        return { ok: false, message: 'LOTO LOCKOUT: Remove LOTO padlock before operating DS-EF1.' };
      }
      p.disconnectorOpen = !p.disconnectorOpen;
      return { ok: true };
    }

    if (operation === 'TOGGLE_LOTO') {
      if (p.breakers['52-EF1'].closed || p.breakers['52-BT1'].closed) {
        return { ok: false, message: 'SAFETY INTERLOCK: Open 52-EF1 and Bus Tie 52-BT1 before applying LOTO.' };
      }
      if (!p.disconnectorOpen) {
        return { ok: false, message: 'ISOLATION INTERLOCK: Rack open visible isolator DS-EF1 before applying LOTO.' };
      }
      p.lotoApplied = !p.lotoApplied;
      return { ok: true };
    }

    if (operation === 'PROVE_METER') {
      if (!p.lotoApplied) {
        return { ok: false, message: 'NFPA 70E PROTOCOL: Apply LOTO before starting Live-Dead-Live verification.' };
      }
      const phasesDone = ['A', 'B', 'C'].every((ph) => p.phaseReadingsVac[ph as 'A' | 'B' | 'C'] !== undefined);
      if (!p.meterProvedBefore) {
        p.meterProvedBefore = true;
      } else if (phasesDone) {
        p.meterProvedAfter = true;
      } else {
        return { ok: false, message: 'Test Phases A, B, and C before performing post-test DMM re-prove.' };
      }
      return { ok: true };
    }

    if (operation === 'MEASURE_PHASE') {
      if (!p.meterProvedBefore) {
        return { ok: false, message: 'NFPA 70E VIOLATION: Prove Fluke DMM on known 120 VAC source first.' };
      }
      const phase = params.phase as 'A' | 'B' | 'C';
      if (!['A', 'B', 'C'].includes(phase)) return { ok: false, message: 'Invalid phase.' };
      const isLive = p.breakers['52-EF1'].closed || p.breakers['52-BT1'].closed;
      p.phaseReadingsVac[phase] = isLive ? 7967.0 : 0.2;
      return { ok: true };
    }

    if (operation === 'TOGGLE_EARTH_SWITCH') {
      const apply = Boolean(params.apply);
      if (apply) {
        if (!p.meterProvedAfter) {
          return { ok: false, message: 'EARTHING INTERLOCK: Complete full Live-Dead-Live DMM verification before closing ES-EF1.' };
        }
        p.earthSwitchClosed = true;
      } else {
        p.earthSwitchClosed = false;
      }
      return { ok: true };
    }

    if (operation === 'LOCK_LOAD_SHEET') {
      if (!p.earthSwitchClosed) {
        return { ok: false, message: 'Complete utility fault isolation & earthing before locking dispatch load schedule.' };
      }
      const demand = computeArmedFeederLoadMW(p);
      if (demand > 15) {
        return { ok: false, message: `RESERVE VIOLATION: ${demand} MW armed exceeds 15.0 MW dispatch cap (must shed 52-SH to keep >= 3 MW reserve).` };
      }
      if (!p.breakers['52-HOSP'].closed || !p.breakers['52-WTP'].closed || !p.breakers['52-COMM'].closed) {
        return { ok: false, message: 'CRITICAL LOAD MISSING: Arm 52-HOSP (8 MW), 52-WTP (5 MW), and 52-COMM (2 MW).' };
      }
      p.loadSheetLocked = true;
      return { ok: true };
    }

    if (operation === 'START_GENERATOR') {
      if (!p.loadSheetLocked) {
        return { ok: false, message: 'INTERLOCK: Lock critical feeder load schedule before starting 18 MW gas turbine.' };
      }
      // Keep the present governor and AVR set-points so a corrupted set-point
      // still starts the turbine off-nominal.
      gen.running = true;
      gen.governorRpm = Math.round((gen.frequencyHz / 60.0) * 3600);
      gen.phaseAngleDeg = 48;
      gen.slipHz = Number((gen.frequencyHz - 60.0).toFixed(2));
      return { ok: true };
    }

    if (operation === 'TUNE_GENERATOR') {
      if (!gen.running) return { ok: false, message: 'Start GEN-1 before adjusting governor or AVR.' };
      if (typeof params.frequencyHz === 'number') {
        gen.frequencyHz = Math.max(58.0, Math.min(62.0, Number(params.frequencyHz)));
        gen.governorRpm = Math.round((gen.frequencyHz / 60.0) * 3600);
        gen.slipHz = Number((gen.frequencyHz - 60.0).toFixed(2));
      }
      if (typeof params.voltagePu === 'number') {
        gen.voltagePu = Math.max(0.85, Math.min(1.15, Number(params.voltagePu)));
      }
      return { ok: true };
    }

    if (operation === 'CLOSE_BREAKER') {
      const brk = p.breakers[targetId as BreakerId];
      if (!brk) return { ok: false, message: `Unknown breaker ${targetId}.` };
      if (brk.lockoutRemainingSec > 0) {
        return { ok: false, message: `SEL-751 RELAY LOCKOUT ACTIVE: ${brk.relayTarget} (${brk.lockoutRemainingSec}s remaining).` };
      }
      if (targetId === '52-EF1') {
        return { ok: false, message: 'RELAY BLOCK: Utility feeder EF-1 has an active Phase-C ground fault (ANSI 51G).' };
      }
      if (targetId === '52-G1') {
        if (!gen.running) return { ok: false, message: 'Start turbine GEN-1 before closing 52-G1.' };
        const freqOk = Math.abs(gen.frequencyHz - 60.0) <= 0.10;
        const voltOk = gen.voltagePu >= 0.97 && gen.voltagePu <= 1.03;
        const normAngle = ((gen.phaseAngleDeg + 540) % 360) - 180;
        const phaseOk = Math.abs(normAngle) <= 8.0;

        if (!freqOk || !voltOk || !phaseOk) {
          brk.lockoutRemainingSec = 25;
          brk.relayTarget = 'ANSI 25 SYNC-CHECK TRIP';
          return {
            ok: false,
            message: `ANSI 25 SYNC-CHECK TRIP: Out-of-window closure (${gen.frequencyHz.toFixed(2)} Hz, ${gen.voltagePu.toFixed(2)} pu, ${normAngle.toFixed(1)}°). Need 59.9–60.1 Hz, 0.97–1.03 pu, and needle within ±8° of 12 o'clock.`,
          };
        }

        const demand = computeArmedFeederLoadMW(p);
        if (demand > gen.capacityMW) {
          brk.lockoutRemainingSec = 25;
          brk.relayTarget = 'ANSI 50/51 OVERCURRENT';
          return { ok: false, message: `OVERLOAD TRIP: ${demand} MW exceeds 18 MW turbine rating.` };
        }

        brk.closed = true;
        brk.relayTarget = 'SYNC CLOSED';
        gen.phaseAngleDeg = 0;
        gen.slipHz = 0;
        gen.frequencyHz = 60.0;
        p.busEnergized = true;
        p.busVoltageKV = 13.8;
        p.busFrequencyHz = 60.0;
        p.totalLoadMW = demand;
        p.totalLoadMVAR = Number((demand * 0.48).toFixed(1));
        p.spinningReserveMW = gen.capacityMW - demand;
        gen.outputMW = demand;
        gen.outputMVAR = p.totalLoadMVAR;
        updateFeederCurrents(p);
        return { ok: true };
      }

      if (p.loadSheetLocked && targetId === '52-SH') {
        return { ok: false, message: 'Load schedule locked: South Harbor feeder 52-SH must remain shed to preserve 3 MW reserve.' };
      }
      brk.closed = true;
      updateFeederCurrents(p);
      return { ok: true };
    }

    return { ok: false, message: `Unsupported power operation ${operation}.` };
  }

  if (workstation === 'technician') {
    const w = sim.water;

    if (operation === 'SET_VALVE') {
      const valve = w.valves[targetId as 'XV-101' | 'XV-202' | 'XV-305'];
      if (!valve) return { ok: false, message: `Unknown valve ${targetId}.` };
      const nextOpen = Boolean(params.open);
      if (targetId === 'XV-305' && nextOpen && !w.releaseAuthorized) {
        return { ok: false, message: 'QC QUARANTINE LOCKOUT: Complete bench calibration, disinfection, and post-treatment assays before opening XV-305.' };
      }
      valve.open = nextOpen;
      return { ok: true };
    }

    if (operation === 'SET_PUMP') {
      const pump = w.pumps['P-204'];
      if (!w.powered) {
        return { ok: false, message: 'NO POWER ON 52-WTP: Coordinate with Power Systems Engineer to energize Water Plant feeder.' };
      }
      if (pump.highPressureTrip && Boolean(params.running)) {
        pump.highPressureTrip = false;
      }
      const running = Boolean(params.running);
      const idx = Math.max(0, Math.min(100, Number(params.targetFlowIndex ?? 0)));
      if (running && !w.valves['XV-101'].open && !w.valves['XV-202'].open) {
        pump.running = false;
        pump.actualRpm = 0;
        pump.flowGpm = 0;
        pump.dischargePsi = 138;
        pump.highPressureTrip = true;
        return { ok: false, message: 'DEAD-HEAD HIGH-PRESSURE TRIP (138 PSI): Open reservoir bypass valve XV-202 before starting P-204.' };
      }
      pump.running = running;
      pump.targetFlowIndex = running ? idx : 0;
      pump.actualRpm = running ? Math.round((idx / 100) * 1780) : 0;
      pump.flowGpm = running ? Math.round((idx / 100) * 1400) : 0;
      pump.dischargePsi = running ? Math.round(28 + (idx / 100) * 58) : 0;
      return { ok: true };
    }

    if (operation === 'PROVE_BYPASS_FLOW') {
      const pump = w.pumps['P-204'];
      if (w.valves['XV-101'].open || !w.valves['XV-202'].open) {
        return { ok: false, message: 'HYDRAULIC LINEUP ERROR: Isolate contaminated intake XV-101 and open clean bypass XV-202 first.' };
      }
      if (!pump.running || pump.targetFlowIndex < 68 || pump.targetFlowIndex > 76) {
        return { ok: false, message: `FLOW BAND ERROR: P-204 speed index is ${pump.targetFlowIndex}% (${pump.flowGpm} GPM). Set VFD between 68% and 76%.` };
      }
      w.bypassFlowVerified = true;
      // Reservoir bypass water is clean source water; it still needs treatment.
      w.trueRawConductivityUs = 510;
      w.trueTurbidityNtu = 6.5;
      w.trueChlorineMgL = 0.0;
      w.truePh = 7.2;
      if (!sim.cyber.telemetrySpoofActive) {
        w.reportedRawConductivityUs = w.trueRawConductivityUs;
      }
      return { ok: true };
    }

    if (operation === 'LOG_SAMPLE_CUSTODY') {
      const sampleId = String(params.sampleId ?? '').trim();
      const sealNumber = String(params.sealNumber ?? '').trim();
      if (sampleId.length < 4 || sealNumber.length < 4) {
        return { ok: false, message: 'Enter valid Sample ID and Tamper Seal # (minimum 4 characters each).' };
      }
      w.custodyRecord = { sampleId, sealNumber, logged: true };
      return { ok: true };
    }

    if (operation === 'CALIBRATE_BENCH') {
      const condLow = Number(params.condLow);
      const condHigh = Number(params.condHigh);
      const turbZero = Number(params.turbZero);
      const turbSpan = Number(params.turbSpan);
      const ph4 = Number(params.ph4);
      const ph7 = Number(params.ph7);

      const condOk = Math.abs(condLow - 1413) <= 20 && Math.abs(condHigh - 12880) <= 100;
      const turbOk = Math.abs(turbZero - 0) <= 0.1 && Math.abs(turbSpan - 20) <= 0.5;
      const phOk = Math.abs(ph4 - 4.0) <= 0.05 && Math.abs(ph7 - 7.0) <= 0.05;

      if (!condOk || !turbOk || !phOk) {
        return {
          ok: false,
          message: 'CALIBRATION REJECTED: Verify NIST standard values (Cond: 1413 & 12880 uS/cm, Turb: 0.0 & 20.0 NTU, pH: 4.00 & 7.00).',
        };
      }
      w.calibration = {
        conductivityCalibrated: true,
        turbidityCalibrated: true,
        phCalibrated: true,
        allCalibrated: true,
      };
      return { ok: true };
    }

    if (operation === 'COLLECT_AND_ANALYZE_RAW') {
      if (!w.custodyRecord.logged || !w.calibration.allCalibrated) {
        return { ok: false, message: 'Log sample chain-of-custody and lock 2-point instrument calibration first.' };
      }
      w.samples.push({
        id: w.custodyRecord.sampleId,
        source: 'RAW_INTAKE',
        timestampSec: sim.tickCount,
        conductivityUs: w.trueRawConductivityUs,
        turbidityNtu: w.trueTurbidityNtu,
        chlorineMgL: w.trueChlorineMgL,
        ph: w.truePh,
        verifiedByTech: true,
      });
      return { ok: true };
    }

    if (operation === 'DOSE_CHEMICAL_BATCH') {
      if (!w.bypassFlowVerified) {
        return { ok: false, message: 'Isolate contaminated intake and prove reservoir bypass flow before dosing clearwell.' };
      }
      const chemical = String(params.chemical ?? '');
      const lbs = Number(params.lbs ?? 0);
      if (chemical !== 'hypochlorite') {
        return { ok: false, message: 'WRONG REAGENT: Select 12% Sodium Hypochlorite (NaOCl) for clearwell disinfection.' };
      }
      if (Math.abs(lbs - 2085) > 65) {
        return {
          ok: false,
          message: `DOSAGE CALCULATION ERROR (${lbs} lb): Check Plant SOP formula: Mass (lb) = (Volume_MG × 8.34 × Dose_mg/L) ÷ Solution_Fraction.`,
        };
      }
      w.chemicalType = 'hypochlorite';
      w.chemicalDoseLbs = lbs;
      w.targetChlorineMgL = 2.4;
      w.targetTurbidityNtu = 0.22;
      w.truePh = 7.3;
      return { ok: true };
    }

    if (operation === 'RUN_POST_ASSAY') {
      if (w.chemicalDoseLbs === 0) {
        return { ok: false, message: 'Inject disinfection batch before running post-treatment QA assays.' };
      }
      const assay = String(params.assay ?? '');
      if (assay === 'turbidity') w.postAssays.turbidityRun = true;
      if (assay === 'conductivity') w.postAssays.conductivityRun = true;
      if (assay === 'residual') w.postAssays.residualRun = true;
      return { ok: true };
    }

    if (operation === 'SIGN_RELEASE_RECORD') {
      if (!w.postAssays.turbidityRun || !w.postAssays.conductivityRun || !w.postAssays.residualRun) {
        return { ok: false, message: 'Complete all three post-treatment clearwell assays before signing QC release.' };
      }
      w.releaseAuthorized = true;
      w.valves['XV-305'].lockedOut = false;
      return { ok: true };
    }

    return { ok: false, message: `Unsupported water operation ${operation}.` };
  }

  if (workstation === 'hacker') {
    const c = sim.cyber;
    if (operation === 'SYNC_SOC_STATE') {
      if (params.ruleStaged) {
        c.firewallRuleStaged = true;
        c.blockedSourceIp = '198.51.100.24';
        c.blockedPort = 20000;
        c.blockedProtocol = 'TCP';
        c.pivotCountdownSec = 30;
      }
      if (params.relayIsolated) {
        c.firewallRuleApplied = true;
        c.edgeRelayCompromised = false;
        c.telemetrySpoofActive = false;
        c.secondaryPivotActive = false;
        c.pivotCountdownSec = 0;
        c.livePacketFeed = c.livePacketFeed.map((p) => ({ ...p, blocked: true }));
        sim.water.reportedRawConductivityUs = sim.water.trueRawConductivityUs;
      }
      if (params.radioConfigured) {
        c.repeaterR1Channel = 7;
        c.repeaterR2Channel = 7;
        c.cipherSuite = 'AES-256';
        c.preSharedKey = 'INCIDENT-26';
        c.repeatersSynchronized = true;
      }
      return { ok: true };
    }
    return { ok: false, message: `Unsupported cyber operation ${operation}.` };
  }

  if (workstation === 'strategist') {
    const cmdState = sim.command;

    if (operation === 'ASSIGN_AND_DISPATCH_UNIT') {
      const unit = cmdState.units[targetId as 'UNIT-ALPHA' | 'UNIT-BRAVO'];
      if (!unit) return { ok: false, message: `Unknown rescue unit ${targetId}.` };
      if (unit.status !== 'STAGED') {
        return { ok: false, message: `${unit.label} is currently ${unit.status}.` };
      }
      const routeId = String(params.routeId ?? '');
      const facilityId = String(params.facilityId ?? '');
      if (sim.cyber.telemetrySpoofActive) {
        return {
          ok: false,
          message:
            'TELEMETRY UNVERIFIED: Flood gauge feed is under replay attack. Have the Cybersecurity Analyst authenticate telemetry before tasking field units.',
        };
      }
      refreshSectorHydrology(cmdState);
      if (routeId !== 'NORTH_RIDGE' && routeId !== 'SOUTH_UNDERPASS') {
        return { ok: false, message: 'ROUTE ERROR: Select a valid evacuation corridor.' };
      }
      const route = cmdState.sectors[routeId];
      if (!route.roadPassable) {
        const alternate = Object.values(cmdState.sectors).find(
          (sector) => sector.id !== routeId && sector.roadPassable,
        );
        return {
          ok: false,
          message: `ROUTE IMPASSABLE: ${route.label} has ${route.floodDepthFt.toFixed(1)} ft of flood water (high-water vehicle limit ${HIGH_WATER_FORD_LIMIT_FT.toFixed(1)} ft).${alternate ? ` Use ${alternate.label}.` : ' No passable corridor remains.'}`,
        };
      }
      if (!(facilityId in FACILITY_EVACUEES)) {
        return { ok: false, message: 'Select a valid evacuation facility.' };
      }
      const evacueeCount = FACILITY_EVACUEES[facilityId];
      if (evacueeCount > unit.capacity) {
        return {
          ok: false,
          message: `CAPACITY SHORTFALL: ${unit.label} seats ${unit.capacity}; ${FACILITY_LABELS[facilityId]} has ${evacueeCount} evacuees. Assign a unit with at least ${evacueeCount} seats.`,
        };
      }
      unit.status = 'EN_ROUTE';
      unit.assignedFacilityId = facilityId;
      unit.routeId = routeId;
      unit.totalLegSec = 10;
      unit.etaSec = 10;
      cmdState.radioLog.unshift({
        time: formatTime(sim.tickCount),
        callsign: unit.id,
        message: `Copy EOC. Rolling ${route.label} toward ${FACILITY_LABELS[facilityId]}, ETA 10 seconds on the exercise clock.`,
      });
      return { ok: true };
    }

    if (operation === 'ORDER_SHELTER_RETURN') {
      const unit = cmdState.units[targetId as 'UNIT-ALPHA' | 'UNIT-BRAVO'];
      if (!unit || unit.status !== 'ON_SCENE') {
        return { ok: false, message: 'Unit must be ON_SCENE with evacuees boarded before ordering shelter return.' };
      }
      unit.status = 'RETURNING';
      unit.totalLegSec = 10;
      unit.etaSec = 10;
      cmdState.radioLog.unshift({
        time: formatTime(sim.tickCount),
        callsign: unit.id,
        message: `Departing ${FACILITY_LABELS[unit.assignedFacilityId ?? ''] ?? 'the facility'} with ${unit.patientsLoaded} evacuees aboard, inbound North Ridge Shelter.`,
      });
      return { ok: true };
    }

    if (operation === 'RECONCILE_EVACUATION') {
      if (!sim.cyber.repeatersSynchronized) {
        return { ok: false, message: 'COMMS BLOCK: Dispatch repeaters must be synchronized on AES-256 before signing shelter census accountability.' };
      }
      if (!sim.water.releaseAuthorized) {
        return { ok: false, message: 'SHELTER RESOURCE HOLD: Water Quality Technician must certify potable water before closing shelter intake.' };
      }
      const med = Number(params.medicalCount ?? 0);
      const care = Number(params.careCount ?? 0);
      const total = Number(params.shelterCount ?? 0);
      if (cmdState.reconciledEvacuees < 49) {
        return { ok: false, message: `Only ${cmdState.reconciledEvacuees}/49 high-priority evacuees have arrived at North Ridge Shelter.` };
      }
      if (med !== 18 || care !== 31 || total !== 49) {
        return { ok: false, message: 'SHELTER CENSUS MISMATCH: Verify Dialysis Clinic (18) + Bayou Oaks Care Home (31) = 49 total evacuees.' };
      }
      cmdState.manifestVerified = true;
      return { ok: true };
    }

    return { ok: false, message: `Unsupported command operation ${operation}.` };
  }

  return { ok: false, message: `Unknown workstation ${workstation}.` };
}

export function tickSimulation(sim: SimulationState, deltaSec = 1): void {
  if (!sim || sim.paused) return;

  sim.tickCount = (sim.tickCount ?? 0) + deltaSec;
  sim.elapsedSec = (sim.elapsedSec ?? 0) + deltaSec;

  // 1. Power subsystem: slip-frequency synchroscope rotation & breaker relay lockouts
  for (const brk of Object.values(sim.power.breakers)) {
    if (brk.lockoutRemainingSec > 0) {
      brk.lockoutRemainingSec = Math.max(0, brk.lockoutRemainingSec - deltaSec);
    }
  }
  const gen = sim.power.generator;
  if (gen.running && !sim.power.breakers['52-G1'].closed) {
    gen.slipHz = Number((gen.frequencyHz - 60.0).toFixed(2));
    const deltaDeg = gen.slipHz * 360.0 * deltaSec;
    const rawNext = ((gen.phaseAngleDeg + deltaDeg + 540) % 360) - 180;
    gen.phaseAngleDeg = Number(rawNext.toFixed(1));
  }

  // 2. Water subsystem: powered state & exponential chemical kinetics
  sim.water.powered = sim.power.busEnergized && sim.power.breakers['52-WTP'].closed;
  if (sim.water.chemicalDoseLbs > 0) {
    sim.water.trueChlorineMgL = Number(
      (sim.water.trueChlorineMgL + (sim.water.targetChlorineMgL - sim.water.trueChlorineMgL) * 0.35).toFixed(2),
    );
    sim.water.trueTurbidityNtu = Number(
      (sim.water.trueTurbidityNtu + (sim.water.targetTurbidityNtu - sim.water.trueTurbidityNtu) * 0.35).toFixed(2),
    );
  }

  // 3. Cyber subsystem: live packet stream & adversary pivot timer
  if (sim.cyber.telemetrySpoofActive) {
    if (sim.cyber.pivotCountdownSec > 0) {
      sim.cyber.pivotCountdownSec = Math.max(0, sim.cyber.pivotCountdownSec - deltaSec);
      if (sim.cyber.pivotCountdownSec === 0 && !sim.cyber.firewallRuleApplied) {
        sim.cyber.secondaryPivotActive = true;
      }
    }
    if (sim.tickCount % 3 === 0) {
      sim.cyber.livePacketFeed.push({
        timestampSec: sim.tickCount,
        srcIp: '198.51.100.24',
        dstIp: '10.24.8.12',
        protocol: 'TCP',
        dstPort: 20000,
        targetDevice: 'edge-relay-02',
        spoofedField: `AnalogInput 7 = ${430 + (sim.tickCount % 9)} uS/cm (DNP3 REPLAY_SEQ_DUP)`,
        hexPayload: buildDnp3AnalogFrame(430 + (sim.tickCount % 9)),
        blocked: false,
      });
      if (sim.cyber.livePacketFeed.length > 10) {
        sim.cyber.livePacketFeed.shift();
      }
    }
  }

  // 4. Command subsystem: rising surge hydrology & moving GPS rescue units
  if (sim.command.floodStageFt < 4.4) {
    sim.command.floodStageFt = Math.min(
      4.4,
      sim.command.floodStageFt + (sim.command.surgeRateFtPerMin * deltaSec) / 60,
    );
  }
  refreshSectorHydrology(sim.command);

  for (const unit of Object.values(sim.command.units)) {
    if (unit.status === 'EN_ROUTE' && unit.etaSec > 0) {
      unit.etaSec = Math.max(0, unit.etaSec - deltaSec);
      unit.fuelPct = Math.max(10, Number((unit.fuelPct - 0.3).toFixed(1)));
      const dest = WAYPOINTS[unit.assignedFacilityId ?? 'DIALYSIS_CLINIC'] ?? WAYPOINTS.DIALYSIS_CLINIC;
      const ratio = 1 - unit.etaSec / unit.totalLegSec;
      unit.lat = Number((WAYPOINTS.STAGING.lat + (dest.lat - WAYPOINTS.STAGING.lat) * ratio).toFixed(4));
      unit.lon = Number((WAYPOINTS.STAGING.lon + (dest.lon - WAYPOINTS.STAGING.lon) * ratio).toFixed(4));

      if (unit.etaSec === 0) {
        unit.status = 'ON_SCENE';
        unit.patientsLoaded = FACILITY_EVACUEES[unit.assignedFacilityId ?? ''] ?? 25;
        sim.command.radioLog.unshift({
          time: formatTime(sim.tickCount),
          callsign: unit.id,
          message: `On scene at ${FACILITY_LABELS[unit.assignedFacilityId ?? ''] ?? 'the facility'}. ${unit.patientsLoaded} evacuees loaded aboard. Ready for RTB.`,
        });
      }
    } else if (unit.status === 'RETURNING' && unit.etaSec > 0) {
      unit.etaSec = Math.max(0, unit.etaSec - deltaSec);
      unit.fuelPct = Math.max(10, Number((unit.fuelPct - 0.3).toFixed(1)));
      const origin = WAYPOINTS[unit.assignedFacilityId ?? 'DIALYSIS_CLINIC'] ?? WAYPOINTS.DIALYSIS_CLINIC;
      const shelter = WAYPOINTS.NORTH_RIDGE_SHELTER;
      const ratio = 1 - unit.etaSec / unit.totalLegSec;
      unit.lat = Number((origin.lat + (shelter.lat - origin.lat) * ratio).toFixed(4));
      unit.lon = Number((origin.lon + (shelter.lon - origin.lon) * ratio).toFixed(4));

      if (unit.etaSec === 0) {
        const delivered = unit.patientsLoaded;
        sim.command.shelterOccupancy += delivered;
        if (unit.assignedFacilityId === 'DIALYSIS_CLINIC' || unit.assignedFacilityId === 'CARE_HOME') {
          sim.command.reconciledEvacuees = Math.min(49, sim.command.reconciledEvacuees + delivered);
        }
        unit.status = 'STAGED';
        unit.patientsLoaded = 0;
        unit.assignedFacilityId = null;
        unit.routeId = null;
        sim.command.radioLog.unshift({
          time: formatTime(sim.tickCount),
          callsign: unit.id,
          message: `Arrived North Ridge Shelter. Offloaded ${delivered} evacuees to medical triage.`,
        });
      }
    }
  }
}

function clampInjectValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function fireInjectInternal(sim: SimulationState, inject: InjectRecord, atSec: number): boolean {
  if (inject.firedAtSec !== null) return false;
  inject.firedAtSec = atSec;
  const effects = inject.effects;
  const command = sim.command;
  const water = sim.water;
  const gen = sim.power.generator;

  if (typeof effects.floodStageDeltaFt === 'number') {
    command.floodStageFt = Number(clampInjectValue(command.floodStageFt + effects.floodStageDeltaFt, 0, 9).toFixed(2));
  }
  if (typeof effects.surgeRateDeltaFtPerMin === 'number') {
    command.surgeRateFtPerMin = Number(
      clampInjectValue(command.surgeRateFtPerMin + effects.surgeRateDeltaFtPerMin, 0, 0.4).toFixed(3),
    );
  }
  if (typeof effects.waterTurbidityDeltaNtu === 'number') {
    water.trueTurbidityNtu = Number(clampInjectValue(water.trueTurbidityNtu + effects.waterTurbidityDeltaNtu, 0, 100).toFixed(2));
  }
  if (typeof effects.waterConductivityDeltaUs === 'number') {
    water.trueRawConductivityUs = Math.round(clampInjectValue(water.trueRawConductivityUs + effects.waterConductivityDeltaUs, 0, 50000));
  }
  if (typeof effects.waterChlorineDeltaMgL === 'number') {
    water.trueChlorineMgL = Number(clampInjectValue(water.trueChlorineMgL + effects.waterChlorineDeltaMgL, 0, 10).toFixed(2));
  }
  if (typeof effects.reportedConductivityDeltaUs === 'number') {
    water.reportedRawConductivityUs = Math.round(
      clampInjectValue(water.reportedRawConductivityUs + effects.reportedConductivityDeltaUs, 0, 5000),
    );
  }
  // A paralleled generator is held at bus frequency and voltage, so governor
  // and AVR set-point drift only shows while breaker 52-G1 is open.
  if (!sim.power.breakers['52-G1'].closed) {
    if (typeof effects.generatorVoltageDeltaPu === 'number') {
      gen.voltagePu = Number(clampInjectValue(gen.voltagePu + effects.generatorVoltageDeltaPu, 0.85, 1.15).toFixed(2));
    }
    if (typeof effects.generatorFrequencyDeltaHz === 'number') {
      gen.frequencyHz = Number(clampInjectValue(gen.frequencyHz + effects.generatorFrequencyDeltaHz, 58, 62).toFixed(2));
      if (gen.running) {
        gen.governorRpm = Math.round((gen.frequencyHz / 60) * 3600);
        gen.slipHz = Number((gen.frequencyHz - 60).toFixed(2));
      }
    }
  }
  if (typeof effects.pivotCountdownDeltaSec === 'number') {
    sim.cyber.pivotCountdownSec = Math.max(0, sim.cyber.pivotCountdownSec + Math.round(effects.pivotCountdownDeltaSec));
  }
  if (typeof effects.shelterCapacityDelta === 'number') {
    command.shelterCapacityTotal = Math.max(1, command.shelterCapacityTotal + Math.round(effects.shelterCapacityDelta));
  }
  if (typeof effects.rescueUnitFuelDeltaPct === 'number') {
    for (const unit of Object.values(command.units)) {
      unit.fuelPct = Number(clampInjectValue(unit.fuelPct + effects.rescueUnitFuelDeltaPct, 0, 100).toFixed(1));
    }
  }

  refreshSectorHydrology(command);
  command.radioLog.unshift({
    time: formatTime(atSec),
    callsign: inject.kind === 'controller' ? 'EXERCISE CONTROL' : 'EOC-NET',
    message: `${inject.title}: ${inject.message}`,
  });
  if (command.radioLog.length > 40) command.radioLog.length = 40;
  return true;
}

// Deliver every scheduled inject whose time has arrived. The caller records the
// returned injects in the evaluation log.
export function applyScheduledInjects(sim: SimulationState): InjectRecord[] {
  const fired: InjectRecord[] = [];
  for (const inject of sim.injects ?? []) {
    if (inject.firedAtSec === null && sim.elapsedSec >= inject.atSec) {
      if (fireInjectInternal(sim, inject, sim.elapsedSec)) fired.push(inject);
    }
  }
  return fired;
}

// Deliver one pending inject immediately (an exercise controller action).
export function triggerInject(sim: SimulationState, injectId: string): InjectRecord | null {
  const inject = (sim.injects ?? []).find((item) => item.id === injectId);
  if (!inject || inject.firedAtSec !== null) return null;
  fireInjectInternal(sim, inject, sim.elapsedSec);
  return inject;
}

export function syncCrisisFromSimulation(crisis: any, sim: SimulationState): void {
  if (!crisis || !sim) return;
  refreshSectorHydrology(sim.command);

  const hospitalPowered = sim.power.busEnergized && sim.power.breakers['52-HOSP'].closed;
  const waterSafe = sim.water.releaseAuthorized && sim.water.valves['XV-305'].open;
  const commsRestored = !sim.cyber.telemetrySpoofActive && sim.cyber.repeatersSynchronized;
  const evacComplete = sim.command.manifestVerified && sim.command.reconciledEvacuees >= 49;

  crisis.hospitalPowered = hospitalPowered;
  if (!hospitalPowered) {
    crisis.hospitalFuelHours = Math.max(0.5, Number((6.0 - sim.tickCount / 3600).toFixed(1)));
  }

  if (hospitalPowered) {
    crisis.gridStatus = 'stable';
  } else if (sim.power.busEnergized) {
    crisis.gridStatus = 'generator_online';
  } else if (sim.power.earthSwitchClosed) {
    crisis.gridStatus = 'isolated';
  } else {
    crisis.gridStatus = 'unstable';
  }

  if (waterSafe) {
    crisis.waterStatus = 'safe';
  } else if (sim.water.chemicalDoseLbs > 0) {
    crisis.waterStatus = 'treated';
  } else if (sim.water.bypassFlowVerified) {
    crisis.waterStatus = 'bypass_active';
  } else if (!sim.water.valves['XV-101'].open) {
    crisis.waterStatus = 'intake_isolated';
  } else {
    crisis.waterStatus = 'contaminated';
  }

  if (commsRestored) {
    crisis.commsStatus = 'restored';
    crisis.telemetryVerified = true;
    crisis.intrusionContained = true;
  } else if (!sim.cyber.telemetrySpoofActive) {
    crisis.commsStatus = 'contained';
    crisis.telemetryVerified = true;
    crisis.intrusionContained = true;
  } else if (sim.cyber.firewallRuleStaged) {
    crisis.commsStatus = 'verified';
    crisis.telemetryVerified = true;
  } else {
    crisis.commsStatus = 'compromised';
  }

  crisis.manifestVerified = sim.command.manifestVerified;
  if (evacComplete) {
    crisis.evacuationStatus = 'complete';
  } else if (
    sim.command.reconciledEvacuees > 0 ||
    Object.values(sim.command.units).some((u) => u.status !== 'STAGED')
  ) {
    crisis.evacuationStatus = 'north_route';
    crisis.boatsDeployed = true;
  } else {
    crisis.evacuationStatus = 'not_started';
  }

  crisis.floodLevel = sim.cyber.telemetrySpoofActive ? 0.85 : sim.command.floodStageFt;
}
