import { useState } from 'react';
import {
  HackerWorkstation,
  EngineerWorkstation,
  StrategistWorkstation,
  TechnicianWorkstation,
} from './SpecialistWorkstations';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Radio,
  ShieldAlert,
  Terminal,
  Zap,
} from 'lucide-react';
import './mission-screen.css';

type RoleId = 'hacker' | 'engineer' | 'strategist' | 'technician';

type MissionScreenProps = {
  mission: any;
  roomCode: string;
  playerName: string;
  roleId: RoleId | null;
  mode: 'multiplayer' | 'solo';
  players: Array<{ id: string; name: string; roleId: RoleId | null; connected: boolean }>;
  connected: boolean;
  actionPending: boolean;
  actionError?: string;
  onSimCommand: (
    workstation: RoleId,
    targetId: string,
    operation: string,
    params?: Record<string, unknown>,
  ) => void;
  onLeave: () => void;
};

const ROLE_LABELS: Record<RoleId, string> = {
  hacker: 'Cybersecurity Analyst',
  engineer: 'Power Systems Engineer',
  technician: 'Water Quality Technician',
  strategist: 'Incident Commander',
};

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function MissionScreen({
  mission,
  roomCode,
  playerName,
  roleId,
  mode,
  players = [],
  connected,
  actionPending,
  actionError,
  onSimCommand,
  onLeave,
}: MissionScreenProps) {
  const [soloActiveRole, setSoloActiveRole] = useState<RoleId>(roleId ?? 'engineer');
  const activeRole: RoleId = mode === 'solo' ? soloActiveRole : (roleId ?? 'engineer');

  const crisis = mission?.crisis;
  const simulation = mission?.simulation;
  const disabled = !connected || actionPending || mission?.phase === 'complete';

  const objectives = [
    {
      id: 'power',
      label: 'Microgrid & Hospital Power',
      done: Boolean(crisis?.hospitalPowered),
      detail: crisis?.gridStatus?.toUpperCase() ?? 'UNSTABLE',
    },
    {
      id: 'water',
      label: 'Potable Water & Bypass',
      done: crisis?.waterStatus === 'safe',
      detail: crisis?.waterStatus?.toUpperCase() ?? 'CONTAMINATED',
    },
    {
      id: 'comms',
      label: 'Telemetry & AES-256 Comms',
      done: crisis?.commsStatus === 'restored',
      detail: crisis?.commsStatus?.toUpperCase() ?? 'COMPROMISED',
    },
    {
      id: 'evac',
      label: 'Priority Sector Evacuation',
      done: crisis?.evacuationStatus === 'complete',
      detail: crisis?.evacuationStatus?.toUpperCase() ?? 'NOT_STARTED',
    },
  ];

  const completedCount = objectives.filter((o) => o.done).length;

  return (
    <main className="command-shell mission-shell">
      <div className="gridwash" aria-hidden="true" />
      <div className="shell-inner mission-inner">
        <header className="mission-masthead">
          <div className="brand" aria-label="Blackout Protocol">
            <div className="brand-mark"><Zap size={16} strokeWidth={2.2} /></div>
            <div>
              <div className="brand-name">BLACKOUT PROTOCOL</div>
              <div className="brand-sub">CIVIL RESPONSE NETWORK // LIVE SIMULATION</div>
            </div>
          </div>

          <div className="mission-link-status" data-connected={connected}>
            <i aria-hidden="true" />
            {connected ? 'FIELD LINK STABLE' : 'FIELD LINK LOST'}
          </div>

          <button type="button" className="secondary-button mission-leave-button" onClick={onLeave}>
            <ArrowLeft size={13} />Leave operation
          </button>
        </header>

        <section className="mission-heading">
          <div className="mission-heading-copy">
            <div className="eyebrow">Active crisis / {mission?.scenarioId?.replace(/_/g, ' ').toUpperCase() || 'DISTRICT RESPONSE'}</div>
            <h1>{ROLE_LABELS[activeRole]} Workstation</h1>
            <p className="mission-briefing">{mission?.briefing}</p>
          </div>

          <div className={`mission-phase-stamp ${mission?.phase === 'complete' ? 'is-complete' : ''}`}>
            {mission?.phase === 'complete' ? <Check size={15} /> : <Clock size={15} />}
            <span>
              {mission?.phase === 'complete'
                ? `SECURED · SCORE ${mission?.score ?? 1000}`
                : `WINDOW ${formatClock(mission?.remainingSeconds ?? 0)}`}
            </span>
          </div>
        </section>

        <div className="mission-identity-strip">
          <div className="mission-identity-item">
            <span className="mission-micro-label">Command channel</span>
            <strong>{roomCode}</strong>
          </div>
          <div className="mission-identity-item">
            <span className="mission-micro-label">Operator / Console</span>
            <strong>{playerName} · {ROLE_LABELS[activeRole]}</strong>
          </div>
          <div className="mission-identity-item">
            <span className="mission-micro-label">Objectives secured</span>
            <strong><Radio size={13} /> {completedCount} / 4</strong>
          </div>
        </div>

        {mode === 'solo' && (
          <div className="ws-role-switcher" role="tablist" aria-label="Solo specialist console switcher">
            {(['hacker', 'engineer', 'technician', 'strategist'] as RoleId[]).map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={activeRole === r}
                className={`ws-role-tab ${activeRole === r ? 'is-active' : ''}`}
                onClick={() => setSoloActiveRole(r)}
              >
                <Terminal size={13} />
                {ROLE_LABELS[r]}
              </button>
            ))}
          </div>
        )}

        {actionError && (
          <div className="ws-error-banner" role="alert">
            <AlertTriangle size={15} />
            <span>{actionError}</span>
          </div>
        )}

        <div className="mission-workspace">
          <div className="mission-workstation-host">
            {activeRole === 'hacker' && (
              <HackerWorkstation
                crisis={crisis}
                simulation={simulation}
                disabled={disabled}
                onSimCommand={onSimCommand}
              />
            )}
            {activeRole === 'engineer' && (
              <EngineerWorkstation
                crisis={crisis}
                simulation={simulation}
                disabled={disabled}
                onSimCommand={onSimCommand}
              />
            )}
            {activeRole === 'technician' && (
              <TechnicianWorkstation
                crisis={crisis}
                simulation={simulation}
                disabled={disabled}
                onSimCommand={onSimCommand}
              />
            )}
            {activeRole === 'strategist' && (
              <StrategistWorkstation
                crisis={crisis}
                simulation={simulation}
                disabled={disabled}
                onSimCommand={onSimCommand}
              />
            )}
          </div>

          <aside className="mission-intel-column" aria-label="Cross-domain telemetry">
            <section className="mission-telemetry-panel">
              <div className="mission-panel-kicker"><Activity size={14} /> Cross-domain status</div>
              <div className="mission-metric-row">
                <span>Hospital backup fuel</span>
                <strong>{crisis?.hospitalFuelHours?.toFixed(1) ?? '6.0'} hrs</strong>
              </div>
              <div className="mission-metric-row">
                <span>Surge flood stage</span>
                <strong>{crisis?.floodLevel?.toFixed(2) ?? '3.10'} ft</strong>
              </div>
              <div className="mission-target-list">
                {objectives.map((obj, idx) => (
                  <div className={`mission-target-row ${obj.done ? 'is-energized' : ''}`} key={obj.id}>
                    <span className="mission-target-index">{String(idx + 1).padStart(2, '0')}</span>
                    <span className="mission-target-name">{obj.label}</span>
                    <span className="mission-target-state">
                      {obj.done ? <><Check size={12} /> SECURED</> : obj.detail}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="mission-legend-panel">
              <div className="mission-panel-kicker"><ShieldAlert size={14} /> Live incident log</div>
              <div className="ws-event-feed">
                {(mission?.events ?? []).slice(0, 8).map((ev: any) => (
                  <div key={ev.id} className={`ws-event-item level-${ev.level}`}>
                    <span className="ws-event-time">{ev.time}</span>
                    <span className="ws-event-msg">{ev.message}</span>
                  </div>
                ))}
              </div>
              {Array.isArray(players) && players.length > 1 && (
                <div className="ws-crew-strip">
                  {players.map((p) => (
                    <div key={p.id} className="ws-crew-chip">
                      <span>{p.name}</span>
                      <small>{p.roleId ? ROLE_LABELS[p.roleId] : 'Unassigned'}</small>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>

        <footer className="mission-footer">
          <span>BLACKOUT PROTOCOL // FIELD COMMAND / {roomCode}</span>
          <span>Real-time multi-domain telemetry synchronized at 1 Hz</span>
        </footer>
      </div>
    </main>
  );
}
