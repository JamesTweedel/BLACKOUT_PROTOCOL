import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  Droplets,
  FlaskConical,
  Hand,
  MapPinned,
  Network,
  Power,
  Radio,
  Terminal,
} from 'lucide-react';
import { HackerWorkstation } from './SpecialistWorkstations';
import {
  CompleteBanner,
  FACILITY_NAMES,
  Readout,
  createSimCommand,
  engineerCompleteText,
  engineerReadouts,
  getArmedFeederDemand,
  getEngineerSync,
  hackerReadouts,
  strategistCompleteText,
  strategistReadouts,
  technicianCompleteText,
  technicianReadouts,
  type ReadoutItem,
  type RoleId,
} from './workstation-shared';
import './first-person.css';

type FieldViewProps = {
  role: RoleId;
  crisis: any;
  simulation: any;
  disabled: boolean;
  onSimCommand?: (
    workstation: RoleId,
    targetId: string,
    operation: string,
    params?: Record<string, unknown>,
  ) => void;
};

function HoldButton({
  children,
  onActuate,
  disabled = false,
  holdMs = 450,
  className = '',
  active = false,
  variant = 'press',
  testId,
}: {
  children: ReactNode;
  onActuate: () => void;
  disabled?: boolean;
  holdMs?: number;
  className?: string;
  active?: boolean;
  variant?: 'lever' | 'valve' | 'press' | 'ptt';
  testId?: string;
}) {
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<number | null>(null);
  const actuateRef = useRef(onActuate);
  actuateRef.current = onActuate;

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stop = () => {
    clearTimer();
    setProgress(0);
  };

  const begin = () => {
    if (disabled || timerRef.current !== null) return;
    clearTimer();
    const startedAt = performance.now();
    timerRef.current = window.setInterval(() => {
      const next = Math.min(1, (performance.now() - startedAt) / holdMs);
      setProgress(next);
      if (next >= 1) {
        clearTimer();
        setProgress(0);
        actuateRef.current();
      }
    }, 25);
  };

  useEffect(() => () => clearTimer(), []);
  useEffect(() => {
    if (disabled) {
      clearTimer();
      setProgress(0);
    }
  }, [disabled]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.repeat) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      begin();
    }
  };

  const handleKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      stop();
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    begin();
  };

  return (
    <button
      type="button"
      className={`fpv-hold-btn fpv-hold-${variant} ${active ? 'is-active' : ''} ${className}`.trim()}
      data-testid={testId}
      data-progress={Math.round(progress * 100)}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={stop}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => event.preventDefault()}
      title={disabled ? undefined : 'Press and hold to actuate'}
    >
      <span className="fpv-hold-visual" aria-hidden="true">
        {variant === 'valve' ? (
          <span className="fpv-wheel" style={{ transform: `rotate(${progress * 220}deg)` }}>
            <i />
          </span>
        ) : null}
        {variant === 'lever' ? (
          <span className="fpv-lever">
            <i style={{ transform: `translateY(${progress * 12}px)` }} />
          </span>
        ) : null}
        {variant === 'ptt' ? (
          <span className="fpv-ptt-lamp" data-lit={progress > 0.05 ? 'true' : 'false'}>
            <Radio size={12} />
          </span>
        ) : null}
        {variant === 'press' ? <Hand size={13} /> : null}
      </span>
      <span className="fpv-hold-label">{children}</span>
      <span className="fpv-hold-bar" aria-hidden="true">
        <i style={{ width: `${progress * 100}%` }} />
      </span>
    </button>
  );
}

function FpvGloves() {
  return (
    <>
      <svg className="fpv-glove fpv-glove-left" viewBox="0 0 140 110" aria-hidden="true">
        <path d="M6 110 L20 72 C23 62 32 60 38 66 L46 58 L52 28 C54 18 67 19 66 29 L63 55 L68 24 C70 14 83 15 82 25 L79 56 L84 30 C86 20 99 21 98 32 L96 63 L104 46 C108 37 120 41 116 52 L105 86 C102 97 95 105 84 110 Z" />
        <path d="M18 98 H102" className="fpv-glove-seam" />
      </svg>
      <svg className="fpv-glove fpv-glove-right" viewBox="0 0 140 110" aria-hidden="true">
        <path d="M134 110 L120 72 C117 62 108 60 102 66 L94 58 L88 28 C86 18 73 19 74 29 L77 55 L72 24 C70 14 57 15 58 25 L61 56 L56 30 C54 20 41 21 42 32 L44 63 L36 46 C32 37 20 41 24 52 L35 86 C38 97 45 105 56 110 Z" />
        <path d="M38 98 H122" className="fpv-glove-seam" />
      </svg>
    </>
  );
}

function FpvFrame({
  role,
  icon,
  title,
  sub,
  location,
  camera,
  readouts,
  banner,
  children,
}: {
  role: RoleId;
  icon: ReactNode;
  title: string;
  sub: string;
  location: string;
  camera: string;
  readouts?: ReadoutItem[];
  banner?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`ws-card fpv-card fpv-role-${role} ws-${role}`} data-testid={`field-view-${role}`}>
      <header className="ws-panel-head fpv-head">
        <div className="ws-panel-title-wrap">
          <span className="ws-panel-icon">{icon}</span>
          <div>
            <div className="ws-panel-title">{title}</div>
            <div className="ws-panel-sub">{sub}</div>
          </div>
        </div>
        <span className="fpv-mode-badge">FPV · HANDS-ON</span>
      </header>

      {readouts ? (
        <div className="fpv-status-row">
          {readouts.map((readout) => <Readout key={readout.label} {...readout} />)}
        </div>
      ) : null}

      <div className="fpv-stage">
        <div className="fpv-camera-hud">
          <span>{location}</span>
          <span>{camera}</span>
        </div>
        <div className="fpv-scene-content">{children}</div>
        <div className="fpv-vignette" aria-hidden="true" />
        <FpvGloves />
      </div>

      {banner}
    </section>
  );
}

function LoadingField({ role, icon, title, sub }: { role: RoleId; icon: ReactNode; title: string; sub: string }) {
  return (
    <FpvFrame role={role} icon={icon} title={title} sub={sub} location="FIELD LINK" camera="SYNCING">
      <p className="ws-note">Awaiting server simulation state snapshot...</p>
    </FpvFrame>
  );
}

// ============================================================================
// ENGINEER — FPV SUBSTATION SWITCHGEAR BAY
// ============================================================================
function FieldEngineer({ crisis, simulation, disabled, onSimCommand }: Omit<FieldViewProps, 'role'>) {
  const power = simulation?.power;
  const [governorHz, setGovernorHz] = useState<number>(() => Number((power?.generator?.frequencyHz ?? 60).toFixed(2)));
  const [avrPu, setAvrPu] = useState<number>(() => Number((power?.generator?.voltagePu ?? 1).toFixed(2)));

  useEffect(() => {
    if (!power) return;
    setGovernorHz(Number(power.generator.frequencyHz.toFixed(2)));
    setAvrPu(Number(power.generator.voltagePu.toFixed(2)));
  }, [power?.generator.frequencyHz, power?.generator.voltagePu]);

  if (!power) {
    return <LoadingField role="engineer" icon={<Power size={19} />} title="SUBSTATION SWITCHGEAR BAY" sub="ENGINEER · INITIALIZING FIELD VIEW" />;
  }

  const cmd = createSimCommand('engineer', onSimCommand);
  const gen = power.generator;
  const ef1 = power.breakers['52-EF1'];
  const bt1 = power.breakers['52-BT1'];
  const g1 = power.breakers['52-G1'];
  const armedDemand = getArmedFeederDemand(power);
  const phases = ['A', 'B', 'C'] as const;
  const phasesDone = phases.every((phase) => power.phaseReadingsVac[phase] !== undefined);
  const { freqOk, voltOk, normAngle, phaseOk, syncWindowReady } = getEngineerSync(power);

  return (
    <FpvFrame
      role="engineer"
      icon={<Power size={19} />}
      title="SUBSTATION SWITCHGEAR BAY // FIRST-PERSON FIELD VIEW"
      sub="POWER SYSTEMS ENGINEER · HOLD LEVERS, TURN PROBES, TUNE GENERATOR BY HAND"
      location="13.8 kV SWITCHGEAR BAY A · FLOOR LEVEL"
      camera="CAM 01 · HEAD MOUNTED"
      readouts={engineerReadouts(power)}
      banner={<CompleteBanner text={engineerCompleteText(crisis, power)} />}
    >
      <div className="fpv-grid">
        <div className="fpv-panel">
          <div className="fpv-panel-title">01 // UTILITY INCOMER &amp; ISOLATION</div>
          <p className="fpv-panel-hint">Open the faulted utility breaker, open the bus tie, rack out DS-EF1, then lock LOTO.</p>
          <div className="fpv-control-list">
            <HoldButton
              variant="lever"
              testId="fpv-52-EF1"
              disabled={disabled || !ef1.closed}
              active={!ef1.closed}
              onActuate={() => cmd('52-EF1', 'OPEN_BREAKER')}
            >
              {ef1.closed ? 'HOLD LEVER: OPEN 52-EF1' : '52-EF1 OPEN · FAULT CLEARED'}
            </HoldButton>
            <HoldButton
              variant="lever"
              testId="fpv-52-BT1"
              disabled={disabled || !bt1.closed}
              active={!bt1.closed}
              onActuate={() => cmd('52-BT1', 'OPEN_BREAKER')}
            >
              {bt1.closed ? 'HOLD LEVER: OPEN 52-BT1' : '52-BT1 OPEN'}
            </HoldButton>
            <HoldButton
              variant="lever"
              testId="fpv-DS-EF1"
              disabled={disabled || power.disconnectorOpen || power.lotoApplied}
              active={power.disconnectorOpen}
              onActuate={() => cmd('DS-EF1', 'TOGGLE_DISCONNECTOR')}
            >
              {power.disconnectorOpen ? 'DS-EF1 RACKED OUT' : 'HOLD: RACK OUT DS-EF1'}
            </HoldButton>
            <HoldButton
              testId="fpv-LOTO"
              disabled={disabled || power.lotoApplied || ef1.closed || bt1.closed || !power.disconnectorOpen}
              active={power.lotoApplied}
              onActuate={() => cmd('LOTO-EF1', 'TOGGLE_LOTO')}
            >
              {power.lotoApplied ? 'LOTO PADLOCK LOCKED' : 'HOLD: APPLY LOTO PADLOCK'}
            </HoldButton>
          </div>
        </div>

        <div className="fpv-panel">
          <div className="fpv-panel-title">02 // LIVE-DEAD-LIVE DMM + EARTHING</div>
          <p className="fpv-panel-hint">Prove the meter on 120 V, probe A/B/C, re-prove, then close ES-EF1.</p>
          <div className="fpv-control-list">
            <HoldButton
              variant="probe"
              testId="fpv-prove-before"
              disabled={disabled || !power.lotoApplied || power.meterProvedBefore}
              active={power.meterProvedBefore}
              onActuate={() => cmd('DMM-04', 'PROVE_METER')}
            >
              {power.meterProvedBefore ? 'DMM PROVED ON 120 V' : 'HOLD PROBES: PROVE DMM (120 V)'}
            </HoldButton>
            <div className="fpv-inline-group">
              {phases.map((phase) => {
                const reading = power.phaseReadingsVac[phase];
                return (
                  <HoldButton
                    key={phase}
                    variant="probe"
                    testId={`fpv-phase-${phase}`}
                    disabled={disabled || !power.meterProvedBefore || reading !== undefined}
                    active={reading !== undefined}
                    onActuate={() => cmd('DMM-04', 'MEASURE_PHASE', { phase })}
                  >
                    {reading !== undefined ? `Ø${phase} ${reading.toFixed(1)} V` : `HOLD PROBE Ø${phase}`}
                  </HoldButton>
                );
              })}
            </div>
            <HoldButton
              variant="probe"
              testId="fpv-prove-after"
              disabled={disabled || !phasesDone || power.meterProvedAfter}
              active={power.meterProvedAfter}
              onActuate={() => cmd('DMM-04', 'PROVE_METER')}
            >
              {power.meterProvedAfter ? 'DMM RE-PROVED ON 120 V' : 'HOLD PROBES: RE-PROVE DMM'}
            </HoldButton>
            <HoldButton
              variant="lever"
              testId="fpv-ES-EF1"
              disabled={disabled || power.earthSwitchClosed}
              active={power.earthSwitchClosed}
              onActuate={() => cmd('ES-EF1', 'TOGGLE_EARTH_SWITCH', { apply: true })}
            >
              {power.earthSwitchClosed ? 'ES-EF1 CLOSED · EARTHED' : 'HOLD: CLOSE ES-EF1 EARTH SWITCH'}
            </HoldButton>
          </div>
        </div>

        <div className="fpv-panel">
          <div className="fpv-panel-title">03 // 15 MW FEEDER SCHEDULE</div>
          <p className="fpv-panel-hint">Shed South Harbor, arm the three critical feeders, then lock the load sheet.</p>
          <div className="fpv-control-list">
            <HoldButton
              variant="lever"
              testId="fpv-52-SH"
              disabled={disabled || !power.breakers['52-SH'].closed || power.loadSheetLocked}
              active={!power.breakers['52-SH'].closed}
              onActuate={() => cmd('52-SH', 'OPEN_BREAKER')}
            >
              {power.breakers['52-SH'].closed ? 'HOLD LEVER: SHED 52-SH' : '52-SH SHED · 7 MW FREED'}
            </HoldButton>
            <div className="fpv-inline-group">
              {feederIds.map((id) => {
                const feeder = power.breakers[id];
                if (id === '52-SH') return null;
                return (
                  <HoldButton
                    key={id}
                    variant="lever"
                    testId={`fpv-${id}`}
                    disabled={disabled || feeder.closed}
                    active={feeder.closed}
                    onActuate={() => cmd(id, 'CLOSE_BREAKER')}
                  >
                    {feeder.closed ? `${id} CLOSED` : `HOLD LEVER: CLOSE ${id}`}
                  </HoldButton>
                );
              })}
            </div>
            <HoldButton
              testId="fpv-load-sheet"
              disabled={disabled || power.loadSheetLocked}
              active={power.loadSheetLocked}
              onActuate={() => cmd('LOAD-BUS', 'LOCK_LOAD_SHEET')}
            >
              {power.loadSheetLocked ? '15 MW LOAD SHEET LOCKED' : `HOLD: LOCK LOAD SHEET (${armedDemand} MW)`}
            </HoldButton>
          </div>
        </div>

        <div className="fpv-panel fpv-turbine-panel">
          <div className="fpv-panel-title">04 // TURBINE GEN-1 &amp; SLIP SYNCHROSCOPE</div>
          <p className="fpv-panel-hint">Start the turbine, trim governor and AVR until the needle centres, then close 52-G1 by hand.</p>
          <div className="fpv-turbine-layout">
            <div className="fpv-synchro-box">
              <svg width="96" height="96" viewBox="0 0 100 100" className="fpv-synchro-dial" aria-label="Generator synchroscope">
                <circle cx="50" cy="50" r="44" fill="#050a0e" stroke="#244250" strokeWidth="3" />
                <path d="M 42 8 L 58 8 L 50 21 Z" fill="#34d399" opacity="0.75" />
                <line x1="50" y1="50" x2="50" y2="13" stroke={phaseOk ? '#34d399' : '#fbbf24'} strokeWidth="3.5" strokeLinecap="round" transform={`rotate(${gen.phaseAngleDeg} 50 50)`} />
                <circle cx="50" cy="50" r="5" fill="#00cfe8" />
              </svg>
              <div className="fpv-synchro-metrics">
                <div>FREQ: <strong style={{ color: freqOk ? '#34d399' : '#fbbf24' }}>{gen.frequencyHz.toFixed(2)} Hz</strong></div>
                <div>VOLT: <strong style={{ color: voltOk ? '#34d399' : '#fbbf24' }}>{gen.voltagePu.toFixed(2)} pu</strong></div>
                <div>PHASE: <strong style={{ color: phaseOk ? '#34d399' : '#fbbf24' }}>{normAngle.toFixed(1)}°</strong> · SLIP {gen.slipHz >= 0 ? '+' : ''}{gen.slipHz.toFixed(2)} Hz</div>
                <div className={`fpv-sync-state ${syncWindowReady ? 'is-ready' : ''}`}>{syncWindowReady ? 'SYNC WINDOW READY' : 'SYNC WINDOW OPEN'}</div>
              </div>
            </div>

            <div className="fpv-control-list">
              <HoldButton
                testId="fpv-start-gen"
                disabled={disabled || !power.loadSheetLocked || gen.running}
                active={gen.running}
                onActuate={() => cmd('GEN-1', 'START_GENERATOR')}
              >
                {gen.running ? 'GEN-1 RUNNING' : 'HOLD: START & EXCITE GEN-1'}
              </HoldButton>

              <label className="fpv-dial">
                <span>GOVERNOR SET-POINT · {governorHz.toFixed(2)} Hz (TARGET 59.90–60.10)</span>
                <input
                  type="range"
                  min="58"
                  max="62"
                  step="0.01"
                  value={governorHz}
                  data-testid="fpv-governor"
                  disabled={disabled || !gen.running}
                  onChange={(event) => setGovernorHz(Number(event.target.value))}
                />
              </label>
              <label className="fpv-dial">
                <span>AVR VOLTAGE SET-POINT · {avrPu.toFixed(2)} pu (TARGET 0.97–1.03)</span>
                <input
                  type="range"
                  min="0.85"
                  max="1.15"
                  step="0.01"
                  value={avrPu}
                  data-testid="fpv-avr"
                  disabled={disabled || !gen.running}
                  onChange={(event) => setAvrPu(Number(event.target.value))}
                />
              </label>
              <HoldButton
                testId="fpv-engage-gen"
                disabled={disabled || !gen.running}
                onActuate={() =>
                  cmd('GEN-1', 'TUNE_GENERATOR', {
                    frequencyHz: Number(governorHz.toFixed(2)),
                    voltagePu: Number(avrPu.toFixed(2)),
                  })
                }
              >
                HOLD: ENGAGE GOVERNOR + AVR
              </HoldButton>
              <HoldButton
                variant="lever"
                testId="fpv-52-G1"
                disabled={disabled || !gen.running || g1.closed || g1.lockoutRemainingSec > 0}
                active={g1.closed}
                onActuate={() => cmd('52-G1', 'CLOSE_BREAKER')}
              >
                {g1.closed
                  ? '52-G1 CLOSED · BUS LIVE'
                  : g1.lockoutRemainingSec > 0
                    ? `SEL LOCKOUT ${g1.lockoutRemainingSec}s`
                    : 'HOLD LEVER: CLOSE 52-G1'}
              </HoldButton>
            </div>
          </div>
        </div>
      </div>
    </FpvFrame>
  );
}

const feederIds = ['52-HOSP', '52-WTP', '52-COMM', '52-SH'] as const;

// ============================================================================
// TECHNICIAN — FPV WATER TREATMENT PUMP ROOM
// ============================================================================
function FieldTechnician({ crisis, simulation, disabled, onSimCommand }: Omit<FieldViewProps, 'role'>) {
  const water = simulation?.water;
  const [sampleId, setSampleId] = useState('');
  const [sealNumber, setSealNumber] = useState('');
  const [condLow, setCondLow] = useState('');
  const [condHigh, setCondHigh] = useState('');
  const [turbZero, setTurbZero] = useState('');
  const [turbSpan, setTurbSpan] = useState('');
  const [ph4, setPh4] = useState('');
  const [ph7, setPh7] = useState('');
  const [pumpIndex, setPumpIndex] = useState(() => {
    const target = simulation?.water?.pumps?.['P-204']?.targetFlowIndex;
    return typeof target === 'number' && target > 0 ? target : 50;
  });
  const [doseLbs, setDoseLbs] = useState('');
  const [chemical, setChemical] = useState('hypochlorite');

  const pumpTarget = water?.pumps?.['P-204']?.targetFlowIndex;
  useEffect(() => {
    if (typeof pumpTarget === 'number' && pumpTarget > 0) setPumpIndex(pumpTarget);
  }, [pumpTarget]);

  if (!water) {
    return <LoadingField role="technician" icon={<Droplets size={19} />} title="WATER PLANT PUMP ROOM" sub="TECHNICIAN · INITIALIZING FIELD VIEW" />;
  }

  const cmd = createSimCommand('technician', onSimCommand);
  const xv101 = water.valves['XV-101'];
  const xv202 = water.valves['XV-202'];
  const xv305 = water.valves['XV-305'];
  const p204 = water.pumps['P-204'];
  const latestSample = water.samples?.[water.samples.length - 1];

  return (
    <FpvFrame
      role="technician"
      icon={<FlaskConical size={19} />}
      title="WATER TREATMENT PUMP ROOM // FIRST-PERSON FIELD VIEW"
      sub="WATER QUALITY TECHNICIAN · TURN VALVE WHEELS, RUN PUMP, WORK THE LAB BENCH"
      location="WTP PUMP ROOM B · VALVE MANIFOLD 2"
      camera="CAM 02 · CHEST MOUNTED"
      readouts={technicianReadouts(water)}
      banner={<CompleteBanner text={technicianCompleteText(crisis, water, xv305)} />}
    >
      <div className="fpv-grid">
        <div className="fpv-panel">
          <div className="fpv-panel-title">01 // INTAKE &amp; BYPASS VALVE MANIFOLD</div>
          <p className="fpv-panel-hint">Close raw intake XV-101, open clean reservoir bypass XV-202. Keep the wheels moving until latched.</p>
          <div className="fpv-valve-row">
            <HoldButton
              variant="valve"
              testId="fpv-XV-101"
              disabled={disabled}
              active={xv101.open}
              onActuate={() => cmd('XV-101', 'SET_VALVE', { open: !xv101.open })}
            >
              XV-101 {xv101.open ? 'OPEN' : 'SHUT'} · HOLD TO {xv101.open ? 'CLOSE' : 'OPEN'}
            </HoldButton>
            <HoldButton
              variant="valve"
              testId="fpv-XV-202"
              disabled={disabled}
              active={xv202.open}
              onActuate={() => cmd('XV-202', 'SET_VALVE', { open: !xv202.open })}
            >
              XV-202 {xv202.open ? 'OPEN' : 'SHUT'} · HOLD TO {xv202.open ? 'CLOSE' : 'OPEN'}
            </HoldButton>
          </div>
        </div>

        <div className="fpv-panel">
          <div className="fpv-panel-title">02 // P-204 TRANSFER PUMP &amp; VFD</div>
          <p className="fpv-panel-hint">Set the VFD into the 68–76% flow band and start the pump after bypass is open.</p>
          <div className="fpv-control-list">
            <label className="fpv-dial">
              <span>P-204 VFD ({pumpIndex}% · TARGET 68–76) · {p204.running ? `${p204.flowGpm} GPM · ${p204.dischargePsi} PSI` : 'STOPPED'}</span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={pumpIndex}
                data-testid="fpv-vfd"
                disabled={disabled || !water.powered}
                onChange={(event) => setPumpIndex(Number(event.target.value))}
              />
            </label>
            <div className="fpv-inline-group">
              <HoldButton
                testId="fpv-apply-vfd"
                disabled={disabled || !water.powered}
                onActuate={() => cmd('P-204', 'SET_PUMP', { running: pumpIndex > 0, targetFlowIndex: pumpIndex })}
              >
                HOLD: APPLY VFD &amp; RUN P-204
              </HoldButton>
              <HoldButton
                testId="fpv-prove-flow"
                disabled={disabled || !p204.running}
                active={water.bypassFlowVerified}
                onActuate={() => cmd('P-204', 'PROVE_BYPASS_FLOW')}
              >
                {water.bypassFlowVerified ? 'BYPASS FLOW VERIFIED' : 'HOLD: PROVE BYPASS FLOW BAND'}
              </HoldButton>
            </div>
          </div>
        </div>

        <div className="fpv-panel fpv-bench-panel">
          <div className="fpv-panel-title">03 // FIELD LAB BENCH · CUSTODY &amp; CALIBRATION</div>
          <p className="fpv-panel-hint">Log the sealed sample, enter NIST standards (1413 / 12880 µS, 0 / 20 NTU, pH 4 / 7), then run the raw sample.</p>
          <div className="fpv-input-grid">
            <input placeholder="Sample ID (e.g. GC-RW-041)" value={sampleId} onChange={(event) => setSampleId(event.target.value)} disabled={disabled} />
            <input placeholder="Tamper Seal # (e.g. SEAL-8841)" value={sealNumber} onChange={(event) => setSealNumber(event.target.value)} disabled={disabled} />
            <input placeholder="Cond Low (µS/cm)" value={condLow} onChange={(event) => setCondLow(event.target.value)} disabled={disabled} />
            <input placeholder="Cond High (µS/cm)" value={condHigh} onChange={(event) => setCondHigh(event.target.value)} disabled={disabled} />
            <input placeholder="Turb Zero (NTU)" value={turbZero} onChange={(event) => setTurbZero(event.target.value)} disabled={disabled} />
            <input placeholder="Turb Span (NTU)" value={turbSpan} onChange={(event) => setTurbSpan(event.target.value)} disabled={disabled} />
            <input placeholder="pH Low Buffer" value={ph4} onChange={(event) => setPh4(event.target.value)} disabled={disabled} />
            <input placeholder="pH Mid Buffer" value={ph7} onChange={(event) => setPh7(event.target.value)} disabled={disabled} />
          </div>
          <div className="fpv-inline-group">
            <HoldButton
              testId="fpv-log-custody"
              disabled={disabled || water.custodyRecord.logged}
              active={water.custodyRecord.logged}
              onActuate={() => cmd('CUSTODY', 'LOG_SAMPLE_CUSTODY', { sampleId, sealNumber })}
            >
              {water.custodyRecord.logged ? 'CUSTODY LOGGED' : 'HOLD: LOG SAMPLE CUSTODY'}
            </HoldButton>
            <HoldButton
              testId="fpv-calibrate"
              disabled={disabled || water.calibration.allCalibrated}
              active={water.calibration.allCalibrated}
              onActuate={() =>
                cmd('LAB-BENCH', 'CALIBRATE_BENCH', {
                  condLow: Number(condLow),
                  condHigh: Number(condHigh),
                  turbZero: Number(turbZero),
                  turbSpan: Number(turbSpan),
                  ph4: Number(ph4),
                  ph7: Number(ph7),
                })
              }
            >
              {water.calibration.allCalibrated ? 'BENCH CALIBRATED' : 'HOLD: CALIBRATE BENCH'}
            </HoldButton>
            <HoldButton
              testId="fpv-analyze-raw"
              disabled={disabled || !water.custodyRecord.logged || !water.calibration.allCalibrated}
              active={water.samples.length > 0}
              onActuate={() => cmd('GC-RW-041', 'COLLECT_AND_ANALYZE_RAW')}
            >
              {water.samples.length > 0 ? 'RAW SAMPLE ANALYZED' : 'HOLD: ANALYZE RAW SAMPLE'}
            </HoldButton>
          </div>
          {latestSample ? (
            <small className="fpv-small">
              Raw sample {latestSample.id}: pH {Number(latestSample.ph).toFixed(2)} · turbidity {latestSample.turbidityNtu} NTU · conductivity {latestSample.conductivityUs} µS/cm · free Cl2 {latestSample.chlorineMgL} mg/L
            </small>
          ) : null}
        </div>

        <div className="fpv-panel">
          <div className="fpv-panel-title">04 // DISINFECTION SKID &amp; RELEASE HEADER</div>
          <p className="fpv-panel-hint">Shock dose: 12.0 mg/L across 2.50 MG clearwell. Formula: Mass (lb) = (2.50 × 8.34 × 12.0) ÷ 0.12.</p>
          <div className="fpv-control-list">
            <div className="fpv-inline-group">
              <select value={chemical} onChange={(event) => setChemical(event.target.value)} disabled={disabled} aria-label="Disinfection chemical">
                <option value="hypochlorite">12% Sodium Hypochlorite (NaOCl)</option>
                <option value="alum">Aluminum Sulfate Coagulant</option>
              </select>
              <input type="number" placeholder="Mass (lb)" value={doseLbs} onChange={(event) => setDoseLbs(event.target.value)} disabled={disabled} />
            </div>
            <HoldButton
              testId="fpv-inject-chemical"
              disabled={disabled || !doseLbs || water.chemicalDoseLbs > 0}
              active={water.chemicalDoseLbs > 0}
              onActuate={() => cmd('CHEM-SKID-1', 'DOSE_CHEMICAL_BATCH', { chemical, lbs: Number(doseLbs) })}
            >
              {water.chemicalDoseLbs > 0 ? 'CHEMICAL BATCH INJECTED' : 'HOLD: INJECT CHEMICAL BATCH'}
            </HoldButton>
            <div className="fpv-inline-group">
              <HoldButton
                testId="fpv-turb-assay"
                disabled={disabled || water.chemicalDoseLbs === 0 || water.postAssays.turbidityRun}
                active={water.postAssays.turbidityRun}
                onActuate={() => cmd('QA-LAB', 'RUN_POST_ASSAY', { assay: 'turbidity' })}
              >
                {water.postAssays.turbidityRun ? 'TURB ASSAY DONE' : 'HOLD: TURB ASSAY'}
              </HoldButton>
              <HoldButton
                testId="fpv-cond-assay"
                disabled={disabled || water.chemicalDoseLbs === 0 || water.postAssays.conductivityRun}
                active={water.postAssays.conductivityRun}
                onActuate={() => cmd('QA-LAB', 'RUN_POST_ASSAY', { assay: 'conductivity' })}
              >
                {water.postAssays.conductivityRun ? 'COND ASSAY DONE' : 'HOLD: COND ASSAY'}
              </HoldButton>
              <HoldButton
                testId="fpv-cl2-assay"
                disabled={disabled || water.chemicalDoseLbs === 0 || water.postAssays.residualRun}
                active={water.postAssays.residualRun}
                onActuate={() => cmd('QA-LAB', 'RUN_POST_ASSAY', { assay: 'residual' })}
              >
                {water.postAssays.residualRun ? 'CL2 ASSAY DONE' : 'HOLD: CL2 ASSAY'}
              </HoldButton>
            </div>
            <HoldButton
              testId="fpv-sign-release"
              disabled={disabled || !water.postAssays.turbidityRun || !water.postAssays.conductivityRun || !water.postAssays.residualRun || water.releaseAuthorized}
              active={water.releaseAuthorized}
              onActuate={() => cmd('QC-RELEASE', 'SIGN_RELEASE_RECORD')}
            >
              {water.releaseAuthorized ? 'QC RELEASE SIGNED' : 'HOLD: SIGN QC RELEASE & UNLOCK XV-305'}
            </HoldButton>
            <HoldButton
              variant="valve"
              testId="fpv-XV-305"
              disabled={disabled || !water.releaseAuthorized || xv305.open}
              active={xv305.open}
              onActuate={() => cmd('XV-305', 'SET_VALVE', { open: true })}
            >
              {xv305.open ? 'XV-305 OPEN · CITY MAIN ONLINE' : water.releaseAuthorized ? 'HOLD WHEEL: OPEN XV-305' : 'XV-305 LOCKED · QC HOLD'}
            </HoldButton>
          </div>
        </div>
      </div>
    </FpvFrame>
  );
}

// ============================================================================
// STRATEGIST — FPV MOBILE COMMAND TENT
// ============================================================================
function FieldStrategist({ crisis, simulation, disabled, onSimCommand }: Omit<FieldViewProps, 'role'>) {
  const cmdState = simulation?.command;
  const [selectedRoute, setSelectedRoute] = useState<'NORTH_RIDGE' | 'SOUTH_UNDERPASS' | ''>('');
  const [selectedUnit, setSelectedUnit] = useState<'UNIT-ALPHA' | 'UNIT-BRAVO'>('UNIT-ALPHA');
  const [selectedFacility, setSelectedFacility] = useState<'DIALYSIS_CLINIC' | 'CARE_HOME' | 'RESIDENTIAL_ZONE' | ''>('');
  const [medicalCount, setMedicalCount] = useState('');
  const [careCount, setCareCount] = useState('');
  const [shelterCount, setShelterCount] = useState('');

  if (!cmdState) {
    return <LoadingField role="strategist" icon={<MapPinned size={19} />} title="MOBILE COMMAND TENT" sub="INCIDENT COMMANDER · INITIALIZING FIELD VIEW" />;
  }

  const cmd = createSimCommand('strategist', onSimCommand);
  const alpha = cmdState.units['UNIT-ALPHA'];
  const bravo = cmdState.units['UNIT-BRAVO'];
  const northSector = cmdState.sectors['NORTH_RIDGE'];
  const southSector = cmdState.sectors['SOUTH_UNDERPASS'];
  const telemetryTrusted = !simulation?.cyber.telemetrySpoofActive;
  const radioOnline = Boolean(simulation?.cyber.repeatersSynchronized);
  const selectedUnitState = cmdState.units[selectedUnit];
  const canDispatch = Boolean(
    selectedRoute &&
      selectedFacility &&
      selectedUnitState &&
      selectedUnitState.status === 'STAGED',
  );

  return (
    <FpvFrame
      role="strategist"
      icon={<MapPinned size={19} />}
      title="MOBILE COMMAND TENT // FIRST-PERSON FIELD VIEW"
      sub="INCIDENT COMMANDER · PLOT THE ROUTE, WORK THE RADIO, SIGN THE CENSUS"
      location="PARISH EOC · MOBILE COMMAND TENT"
      camera="CAM 03 · DESK LEVEL"
      readouts={strategistReadouts(cmdState, radioOnline)}
      banner={<CompleteBanner text={strategistCompleteText(crisis, cmdState)} />}
    >
      {!telemetryTrusted ? (
        <p className="ws-note warning">
          TELEMETRY INTEGRITY WARNING: Flood gauge replay anomaly active. Coordinate with Cybersecurity Analyst to verify sensor baseline before committing field elements.
        </p>
      ) : null}

      <div className="fpv-grid">
        <div className="fpv-panel">
          <div className="fpv-panel-title">01 // PLOT CORRIDOR ON THE MAP TABLE</div>
          <div className="fpv-inline-group">
            <button
              type="button"
              className={`fpv-map-pin ${selectedRoute === 'NORTH_RIDGE' ? 'is-selected' : ''}`}
              disabled={disabled}
              onClick={() => setSelectedRoute('NORTH_RIDGE')}
            >
              <b>NORTH RIDGE ROAD</b>
              <small>{northSector?.roadPassable ? 'PASSABLE' : 'FLOODED'} · {northSector?.floodDepthFt?.toFixed(1) ?? '--'} ft</small>
            </button>
            <button
              type="button"
              className={`fpv-map-pin danger ${selectedRoute === 'SOUTH_UNDERPASS' ? 'is-selected' : ''}`}
              disabled={disabled}
              onClick={() => setSelectedRoute('SOUTH_UNDERPASS')}
            >
              <b>SOUTH UNDERPASS</b>
              <small>{southSector?.roadPassable ? 'PASSABLE' : 'FLOODED'} · {southSector?.floodDepthFt?.toFixed(1) ?? '--'} ft</small>
            </button>
          </div>
          <div className="fpv-panel-title fpv-sub-title">02 // PICK THE FACILITY ON THE MAP</div>
          <div className="fpv-map-grid">
            {(['DIALYSIS_CLINIC', 'CARE_HOME', 'RESIDENTIAL_ZONE'] as const).map((facilityId) => (
              <button
                key={facilityId}
                type="button"
                className={`fpv-site ${selectedFacility === facilityId ? 'is-selected' : ''}`}
                disabled={disabled}
                onClick={() => setSelectedFacility(facilityId)}
              >
                <small>{facilityId === 'DIALYSIS_CLINIC' ? 'CRITICAL MEDICAL · 18 EVACUEES' : facilityId === 'CARE_HOME' ? 'ASSISTED EVACUATION · 31 RESIDENTS' : 'GENERAL POPULATION · 25 REQUESTS'}</small>
                <b>{FACILITY_NAMES[facilityId]}</b>
              </button>
            ))}
          </div>
          <HoldButton
            variant="ptt"
            testId="fpv-ptt-dispatch"
            disabled={disabled || !canDispatch}
            onActuate={() => {
              if (!selectedRoute || !selectedFacility) return;
              cmd(selectedUnit, 'ASSIGN_AND_DISPATCH_UNIT', { facilityId: selectedFacility, routeId: selectedRoute });
            }}
          >
            HOLD PTT: DISPATCH {selectedUnit} → {selectedFacility ? FACILITY_NAMES[selectedFacility] : 'SELECT SITE'}
          </HoldButton>
        </div>

        <div className="fpv-panel">
          <div className="fpv-panel-title">03 // FIELD RADIO HANDSETS</div>
          <div className="fpv-radio-stack">
            {[alpha, bravo].map((unit) => {
              if (!unit) return null;
              const selected = selectedUnit === unit.id;
              return (
                <div key={unit.id} className={`fpv-radio-card ${selected ? 'is-selected' : ''}`}>
                  <div className="fpv-radio-head">
                    <b>{unit.label} · {unit.capacity} SEATS</b>
                    <span>FUEL {unit.fuelPct}%</span>
                  </div>
                  <small>
                    Status: <strong>{unit.status}</strong>
                    {unit.etaSec > 0 ? ` · ETA 00:${String(unit.etaSec).padStart(2, '0')}` : ''}
                    {unit.assignedFacilityId ? ` · ${FACILITY_NAMES[unit.assignedFacilityId] ?? unit.assignedFacilityId}` : ''}
                    {unit.patientsLoaded > 0 ? ` · ${unit.patientsLoaded} aboard` : ''}
                  </small>
                  {unit.status === 'STAGED' ? (
                    <button
                      type="button"
                      className={`fpv-select-btn ${selected ? 'is-selected' : ''}`}
                      disabled={disabled}
                      onClick={() => setSelectedUnit(unit.id)}
                    >
                      {selected ? 'RADIO SELECTED' : 'GRAB THIS RADIO'}
                    </button>
                  ) : null}
                  {unit.status === 'ON_SCENE' ? (
                    <HoldButton
                      variant="ptt"
                      testId={`fpv-order-rtb-${unit.id}`}
                      disabled={disabled}
                      onActuate={() => cmd(unit.id, 'ORDER_SHELTER_RETURN')}
                    >
                      HOLD PTT: ORDER RTB ({unit.patientsLoaded} EVACUEES)
                    </HoldButton>
                  ) : null}
                </div>
              );
            })}
          </div>
          {(cmdState.radioLog ?? []).length > 0 ? (
            <div className="fpv-radio-log">
              {cmdState.radioLog.slice(0, 3).map((entry: any, index: number) => (
                <div key={index}>
                  <strong>{entry.callsign}:</strong> {entry.message}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="fpv-panel fpv-span-2">
          <div className="fpv-panel-title">04 // SHELTER CENSUS CLIPBOARD · RECONCILED {cmdState.reconciledEvacuees}/49</div>
          {cmdState.reconciledEvacuees > 0 ? (
            <>
              <div className="fpv-input-grid fpv-input-grid-3">
                <label className="fpv-field-label">
                  Dialysis clinic count
                  <input type="number" min="0" value={medicalCount} onChange={(event) => setMedicalCount(event.target.value)} placeholder="Clinic" disabled={disabled} />
                </label>
                <label className="fpv-field-label">
                  Care home count
                  <input type="number" min="0" value={careCount} onChange={(event) => setCareCount(event.target.value)} placeholder="Care home" disabled={disabled} />
                </label>
                <label className="fpv-field-label">
                  Total count
                  <input type="number" min="0" value={shelterCount} onChange={(event) => setShelterCount(event.target.value)} placeholder="Total" disabled={disabled} />
                </label>
              </div>
              <HoldButton
                testId="fpv-certify-census"
                disabled={disabled || !medicalCount || !careCount || !shelterCount}
                active={cmdState.manifestVerified}
                onActuate={() =>
                  cmd('EOC-MANIFEST', 'RECONCILE_EVACUATION', {
                    medicalCount: Number(medicalCount),
                    careCount: Number(careCount),
                    shelterCount: Number(shelterCount),
                  })
                }
              >
                {cmdState.manifestVerified
                  ? 'SHELTER CENSUS CERTIFIED'
                  : `HOLD STAMP: CERTIFY CENSUS (${cmdState.reconciledEvacuees}/49 AT SHELTER)`}
              </HoldButton>
            </>
          ) : (
            <small className="fpv-small">Units must board and return to North Ridge Shelter before the census clipboard unlocks. Reconciled: {cmdState.reconciledEvacuees}/49.</small>
          )}
        </div>
      </div>
    </FpvFrame>
  );
}

// ============================================================================
// HACKER — FPV OT SOC DESK (MANUAL TERMINAL)
// ============================================================================
function FieldHacker({ crisis, simulation, disabled, onSimCommand }: Omit<FieldViewProps, 'role'>) {
  const cyber = simulation?.cyber;
  if (!cyber) {
    return <LoadingField role="hacker" icon={<Terminal size={19} />} title="OT SECURITY OPERATIONS DESK" sub="CYBERSECURITY ANALYST · INITIALIZING FIELD VIEW" />;
  }

  return (
    <FpvFrame
      role="hacker"
      icon={<Network size={19} />}
      title="OT SOC // FIRST-PERSON FIELD DESK"
      sub="CYBERSECURITY ANALYST · TYPE LIVE COMMANDS, PATCH THE RELAY RACK, RE-KEY THE RADIOS"
      location="OT-SOC NODE 01 · FIELD LAPTOP"
      camera="CAM 04 · DESK LEVEL"
      readouts={hackerReadouts(cyber)}
    >
      <div className="fpv-soc-layout">
        <div className="fpv-server-rack" aria-label="Field relay rack status">
          <div className="fpv-panel-title">RELAY RACK · EDGE-02</div>
          <div className="fpv-rack-unit">
            <span className={`fpv-led ${cyber.edgeRelayCompromised ? 'is-bad' : 'is-good'}`} />
            <span>EDGE-RELAY-02</span>
            <small>{cyber.edgeRelayCompromised ? 'REPLAY INGRESS' : 'ACL ISOLATED'}</small>
          </div>
          <div className="fpv-rack-unit">
            <span className={`fpv-led ${cyber.firewallRuleApplied ? 'is-good' : cyber.firewallRuleStaged ? 'is-warn' : 'is-bad'}`} />
            <span>FW-OT-01</span>
            <small>{cyber.firewallRuleApplied ? 'IOC DROP ACTIVE' : cyber.firewallRuleStaged ? 'RULE STAGED' : 'NO RULE'}</small>
          </div>
          <div className="fpv-rack-unit">
            <span className={`fpv-led ${cyber.repeatersSynchronized ? 'is-good' : 'is-bad'}`} />
            <span>RADIO R1 / R2</span>
            <small>{cyber.repeatersSynchronized ? 'CH-7 AES-256' : 'CHANNEL DRIFT'}</small>
          </div>
          <p className="fpv-panel-hint">Use the field laptop terminal. Type <strong>help</strong> for commands. Press Tab to complete and Enter to run.</p>
        </div>
        <div className="fpv-laptop-screen">
          <div className="fpv-laptop-bezel">
            <HackerWorkstation
              crisis={crisis}
              simulation={simulation}
              disabled={disabled}
              onSimCommand={onSimCommand}
              embedded
            />
          </div>
          <div className="fpv-keyboard-hint">
            <Terminal size={12} /> MANUAL TERMINAL · TYPE / TAB / ENTER
          </div>
        </div>
      </div>
    </FpvFrame>
  );
}

export default function FirstPersonView(props: FieldViewProps) {
  if (props.role === 'engineer') return <FieldEngineer {...props} />;
  if (props.role === 'technician') return <FieldTechnician {...props} />;
  if (props.role === 'strategist') return <FieldStrategist {...props} />;
  return <FieldHacker {...props} />;
}
