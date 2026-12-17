export type RoleId = 'hacker' | 'engineer' | 'strategist' | 'technician';

export type SimCommandResult = { ok: boolean; error?: string };

export type FieldCommandFeedback = {
  id: number;
  role: RoleId;
  targetId: string;
  operation: string;
  status: 'pending' | 'ok' | 'error';
  message: string;
};

export type CommandHandler = (
  workstation: RoleId,
  targetId: string,
  operation: string,
  params?: Record<string, unknown>,
) => void | Promise<SimCommandResult | unknown>;

export type WorkstationProps = {
  crisis: any;
  simulation: any;
  disabled: boolean;
  onSimCommand?: CommandHandler;
};

export type FieldDrafts = {
  engineer: {
    governorHz: number | null;
    avrPu: number | null;
  };
  technician: {
    sampleId: string;
    sealNumber: string;
    condLow: string;
    condHigh: string;
    turbZero: string;
    turbSpan: string;
    ph4: string;
    ph7: string;
    pumpIndex: number | null;
    doseLbs: string;
    chemical: string;
  };
  strategist: {
    selectedRoute: '' | 'NORTH_RIDGE' | 'SOUTH_UNDERPASS';
    selectedUnit: 'UNIT-ALPHA' | 'UNIT-BRAVO';
    selectedFacility: '' | 'DIALYSIS_CLINIC' | 'CARE_HOME' | 'RESIDENTIAL_ZONE';
    medicalCount: string;
    careCount: string;
    shelterCount: string;
  };
  hacker: {
    cliInput: string;
  };
};

export function createFieldDrafts(): FieldDrafts {
  return {
    engineer: { governorHz: null, avrPu: null },
    technician: {
      sampleId: '',
      sealNumber: '',
      condLow: '',
      condHigh: '',
      turbZero: '',
      turbSpan: '',
      ph4: '',
      ph7: '',
      pumpIndex: null,
      doseLbs: '',
      chemical: 'hypochlorite',
    },
    strategist: {
      selectedRoute: '',
      selectedUnit: 'UNIT-ALPHA',
      selectedFacility: '',
      medicalCount: '',
      careCount: '',
      shelterCount: '',
    },
    hacker: { cliInput: '' },
  };
}

const FIELD_DRAFT_STORAGE_PREFIX = 'blackout-field-drafts:';

export function fieldDraftStorageKey(roomCode: string, playerName: string): string {
  return `${FIELD_DRAFT_STORAGE_PREFIX}${roomCode.trim().toUpperCase()}:${playerName.trim()}`;
}

export function readFieldDrafts(key: string): FieldDrafts {
  const base = createFieldDrafts();
  try {
    if (typeof localStorage === 'undefined') return base;
    const raw = localStorage.getItem(key);
    if (!raw) return base;
    const data = JSON.parse(raw) as Partial<FieldDrafts>;
    const textValue = (value: unknown, fallback: string) =>
      typeof value === 'string' ? value.slice(0, 200) : fallback;
    const numberOrNull = (value: unknown) =>
      typeof value === 'number' && Number.isFinite(value) ? value : null;
    const engineer = data.engineer ?? base.engineer;
    const technician = data.technician ?? base.technician;
    const strategist = data.strategist ?? base.strategist;
    const hacker = data.hacker ?? base.hacker;
    return {
      engineer: {
        governorHz: numberOrNull(engineer.governorHz),
        avrPu: numberOrNull(engineer.avrPu),
      },
      technician: {
        sampleId: textValue(technician.sampleId, base.technician.sampleId),
        sealNumber: textValue(technician.sealNumber, base.technician.sealNumber),
        condLow: textValue(technician.condLow, base.technician.condLow),
        condHigh: textValue(technician.condHigh, base.technician.condHigh),
        turbZero: textValue(technician.turbZero, base.technician.turbZero),
        turbSpan: textValue(technician.turbSpan, base.technician.turbSpan),
        ph4: textValue(technician.ph4, base.technician.ph4),
        ph7: textValue(technician.ph7, base.technician.ph7),
        pumpIndex: numberOrNull(technician.pumpIndex),
        doseLbs: textValue(technician.doseLbs, base.technician.doseLbs),
        chemical: technician.chemical === 'alum' ? 'alum' : 'hypochlorite',
      },
      strategist: {
        selectedRoute:
          strategist.selectedRoute === 'NORTH_RIDGE' || strategist.selectedRoute === 'SOUTH_UNDERPASS'
            ? strategist.selectedRoute
            : '',
        selectedUnit: strategist.selectedUnit === 'UNIT-BRAVO' ? 'UNIT-BRAVO' : 'UNIT-ALPHA',
        selectedFacility:
          strategist.selectedFacility === 'DIALYSIS_CLINIC' ||
          strategist.selectedFacility === 'CARE_HOME' ||
          strategist.selectedFacility === 'RESIDENTIAL_ZONE'
            ? strategist.selectedFacility
            : '',
        medicalCount: textValue(strategist.medicalCount, base.strategist.medicalCount),
        careCount: textValue(strategist.careCount, base.strategist.careCount),
        shelterCount: textValue(strategist.shelterCount, base.strategist.shelterCount),
      },
      hacker: {
        cliInput: textValue(hacker.cliInput, base.hacker.cliInput),
      },
    };
  } catch {
    return base;
  }
}

export function writeFieldDrafts(key: string, drafts: FieldDrafts): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(drafts));
  } catch {
    // Local storage may be unavailable or full.
  }
}

export function clearFieldDrafts(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    // Local storage may be unavailable.
  }
}

export type ReadoutItem = {
  label: string;
  value: string;
  status: 'good' | 'warn' | 'bad';
};

export const FACILITY_NAMES: Record<string, string> = {
  DIALYSIS_CLINIC: 'Dialysis Clinic',
  CARE_HOME: 'Bayou Oaks Care Home',
  RESIDENTIAL_ZONE: 'Coastal Residential Zone',
};

export function createSimCommand(role: RoleId, onSimCommand?: CommandHandler) {
  return (targetId: string, operation: string, params?: Record<string, unknown>) => {
    onSimCommand?.(role, targetId, operation, params);
  };
}

export function Readout({ label, value, status }: ReadoutItem) {
  return (
    <div className={`ws-readout status-${status}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function CompleteBanner({ text }: { text: string | null }) {
  return text ? <div className="ws-complete">{text}</div> : null;
}

export function hackerReadouts(cyber: any): ReadoutItem[] {
  return [
    {
      label: 'SCADA TELEMETRY',
      value: cyber.telemetrySpoofActive ? 'REPLAY SPOOF ACTIVE' : 'AUTHENTICATED',
      status: cyber.telemetrySpoofActive ? 'bad' : 'good',
    },
    {
      label: 'EDGE-RELAY-02',
      value: cyber.edgeRelayCompromised ? 'COMPROMISED' : 'QUARANTINED',
      status: cyber.edgeRelayCompromised ? 'bad' : 'good',
    },
    {
      label: 'FIREWALL IOC',
      value: cyber.firewallRuleApplied ? 'ENFORCED' : cyber.firewallRuleStaged ? `STAGED (PIVOT ${cyber.pivotCountdownSec}s)` : 'UNCONFIGURED',
      status: cyber.firewallRuleApplied ? 'good' : cyber.firewallRuleStaged ? 'warn' : 'bad',
    },
    {
      label: 'DISPATCH REPEATERS',
      value: cyber.repeatersSynchronized ? 'CH-7 AES-256 SYNC' : 'NO SYNC',
      status: cyber.repeatersSynchronized ? 'good' : 'bad',
    },
  ];
}

export function hackerCompleteText(crisis: any, cyber: any): string | null {
  if (crisis?.commsStatus !== 'restored' || !cyber?.repeatersSynchronized) return null;
  return 'OT NETWORK & DISPATCH CRYPTO SECURED — Replay injection dropped on edge-relay-02; Repeaters R1 & R2 synchronized on Channel 7 (AES-256 / INCIDENT-26).';
}

export function getArmedFeederDemand(power: any): number {
  return (['52-HOSP', '52-WTP', '52-COMM', '52-SH'] as const).reduce(
    (sum, id) => sum + (power.breakers[id].closed ? power.breakers[id].loadMW : 0),
    0,
  );
}

export function getEngineerSync(power: any) {
  const gen = power.generator;
  const freqOk = Math.abs(gen.frequencyHz - 60.0) <= 0.10;
  const voltOk = gen.voltagePu >= 0.97 && gen.voltagePu <= 1.03;
  const normAngle = ((gen.phaseAngleDeg + 540) % 360) - 180;
  const phaseOk = Math.abs(normAngle) <= 8;
  return { freqOk, voltOk, normAngle, phaseOk, syncWindowReady: gen.running && freqOk && voltOk && phaseOk };
}

export function engineerReadouts(power: any): ReadoutItem[] {
  const gen = power.generator;
  const armedDemand = getArmedFeederDemand(power);
  const { syncWindowReady } = getEngineerSync(power);
  return [
    {
      label: '13.8 kV MAIN BUS A',
      value: power.busEnergized ? `${power.busVoltageKV} kV · ${power.busFrequencyHz.toFixed(2)} Hz` : 'DEAD (0.0 kV)',
      status: power.busEnergized ? 'good' : 'bad',
    },
    {
      label: 'LOAD / REACTIVE',
      value: `${power.busEnergized ? power.totalLoadMW : armedDemand} MW · ${power.totalLoadMVAR} MVAR`,
      status: armedDemand === 15 ? 'good' : armedDemand > 15 ? 'bad' : 'warn',
    },
    {
      label: 'ISOLATION / GROUND',
      value: power.earthSwitchClosed ? 'EARTHED' : power.lotoApplied ? 'LOTO LOCKED' : 'UNISOLATED',
      status: power.earthSwitchClosed ? 'good' : power.lotoApplied ? 'warn' : 'bad',
    },
    {
      label: 'TURBINE GEN-1',
      value: gen.running ? `${gen.governorRpm} RPM · Δf ${gen.slipHz >= 0 ? '+' : ''}${gen.slipHz.toFixed(2)}Hz` : 'OFFLINE',
      status: syncWindowReady ? 'good' : gen.running ? 'warn' : 'bad',
    },
  ];
}

export function engineerCompleteText(crisis: any, power: any): string | null {
  if (!crisis?.hospitalPowered || !power?.busEnergized) return null;
  return `MICROGRID ENERGIZED & SYNCHRONIZED — ${power.busVoltageKV} kV @ ${power.busFrequencyHz.toFixed(2)} Hz · ${power.totalLoadMW} MW / ${power.totalLoadMVAR} MVAR · Spinning Reserve ${power.spinningReserveMW} MW.`;
}

export function technicianReadouts(water: any): ReadoutItem[] {
  return [
    {
      label: 'WTP FEEDER 52-WTP',
      value: water.powered ? '13.8 kV ONLINE' : 'NO POWER (WAIT ENG)',
      status: water.powered ? 'good' : 'bad',
    },
    {
      label: 'SCADA vs BENCH COND',
      value: `${water.reportedRawConductivityUs} vs ${water.trueRawConductivityUs} µS`,
      status: water.trueRawConductivityUs > 1000 ? 'bad' : 'good',
    },
    {
      label: 'CLEARWELL KINETICS',
      value: `${water.trueTurbidityNtu} NTU · ${water.trueChlorineMgL} mg/L`,
      status: water.trueChlorineMgL >= 0.2 && water.trueChlorineMgL <= 4.0 ? 'good' : 'warn',
    },
    {
      label: 'QC RELEASE',
      value: water.releaseAuthorized ? 'SIGNED / UNLOCKED' : 'QUARANTINED',
      status: water.releaseAuthorized ? 'good' : 'bad',
    },
  ];
}

export function technicianCompleteText(crisis: any, water: any, xv305: any): string | null {
  if (crisis?.waterStatus !== 'safe' || !water.releaseAuthorized || !xv305?.open) return null;
  return `POTABLE WATER CERTIFIED & ONLINE — Clearwell turbidity ${water.trueTurbidityNtu} NTU, free Cl2 ${water.trueChlorineMgL} mg/L, pH ${water.truePh}. Distribution header XV-305 open.`;
}

export function strategistReadouts(command: any, radioOnline: boolean): ReadoutItem[] {
  const northSector = command.sectors['NORTH_RIDGE'];
  const southSector = command.sectors['SOUTH_UNDERPASS'];
  return [
    {
      label: 'COASTAL SURGE',
      value: `${command.floodStageFt.toFixed(2)} ft (+${command.surgeRateFtPerMin.toFixed(2)} ft/min)`,
      status: command.floodStageFt >= 4.5 ? 'bad' : 'warn',
    },
    {
      label: 'NORTH RIDGE',
      value: northSector ? `${northSector.roadPassable ? 'PASSABLE' : 'FLOODED'} (${northSector.floodDepthFt.toFixed(1)} ft)` : '--',
      status: northSector?.roadPassable ? 'good' : 'bad',
    },
    {
      label: 'SOUTH UNDERPASS',
      value: southSector ? `${southSector.roadPassable ? 'PASSABLE' : 'IMPASSABLE'} (${southSector.floodDepthFt.toFixed(1)} ft)` : '--',
      status: southSector?.roadPassable ? 'good' : 'bad',
    },
    {
      label: 'DISPATCH RADIO',
      value: radioOnline ? 'CH-7 AES-256' : 'COMPROMISED',
      status: radioOnline ? 'good' : 'bad',
    },
  ];
}

export function strategistCompleteText(crisis: any, command: any): string | null {
  if (crisis?.evacuationStatus !== 'complete' || !command) return null;
  return `EVACUATION ACCOUNTED FOR — ${command.reconciledEvacuees}/49 high-priority evacuees reconciled at North Ridge Shelter over authenticated AES-256 radio.`;
}
