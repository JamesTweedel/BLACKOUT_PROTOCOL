import { useEffect, useRef, useState } from 'react';
import {
  HackerWorkstation,
  EngineerWorkstation,
  StrategistWorkstation,
  TechnicianWorkstation,
  ControllerWorkstation,
} from './SpecialistWorkstations';
import FirstPersonView from './FirstPersonView';
import {
  fieldDraftStorageKey,
  readFieldDrafts,
  writeFieldDrafts,
  type FieldCommandFeedback,
  type FieldDrafts,
  type SimCommandResult,
} from './workstation-shared';
import { readFieldSoundPreference, writeFieldSoundPreference } from './field-audio';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Eye,
  Monitor,
  Radio,
  ShieldAlert,
  Terminal,
  Zap,
} from 'lucide-react';
import './mission-screen.css';

type RoleId = 'hacker' | 'engineer' | 'strategist' | 'technician';
type LobbyRoleId = RoleId | 'controller';

type MissionScreenProps = {
  mission: any;
  roomCode: string;
  playerName: string;
  roleId: LobbyRoleId | null;
  mode: 'multiplayer' | 'solo';
  players: Array<{ id: string; name: string; roleId: LobbyRoleId | null; connected: boolean }>;
  connected: boolean;
  actionPending: boolean;
  actionError?: string;
  onSimCommand: (
    workstation: RoleId,
    targetId: string,
    operation: string,
    params?: Record<string, unknown>,
  ) => Promise<SimCommandResult> | void;
  onControllerInject?: (payload: Record<string, unknown>) => void;
  onLeave: () => void;
};

const ROLE_LABELS: Record<LobbyRoleId, string> = {
  hacker: 'Cybersecurity Analyst',
  engineer: 'Power Systems Engineer',
  technician: 'Water Quality Technician',
  strategist: 'Incident Commander',
  controller: 'Exercise Controller',
};

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function AfterActionReportView({ aar }: { aar: any }) {
  const ratingTone =
    aar.overallRating === 'Effective' || aar.overallRating === 'Satisfactory'
      ? 'good'
      : aar.overallRating === 'Needs improvement'
        ? 'warn'
        : 'bad';
  return (
    <section className="ws-card ws-aar" data-testid="after-action-report">
      <header className="ws-panel-head">
        <div className="ws-panel-title-wrap">
          <span className="ws-panel-icon"><ShieldAlert size={19} /></span>
          <div>
            <div className="ws-panel-title">AFTER-ACTION REPORT // EXERCISE ASSESSMENT</div>
            <div className="ws-panel-sub">
              GENERATED FROM RECORDED OPERATOR ACTIONS · {aar.outcome === 'complete' ? 'OBJECTIVES MET' : 'RESPONSE WINDOW EXPIRED'} · AAR-STYLE REVIEW, NOT A CERTIFIED HSEEP AAR
            </div>
          </div>
        </div>
      </header>

      <div className="ws-status-strip">
        <div className={`ws-readout status-${ratingTone}`}>
          <span>Overall rating</span>
          <strong>{aar.overallRating} · {aar.overallScore}/100</strong>
        </div>
        <div className="ws-readout">
          <span>Time to resolution</span>
          <strong>{formatClock(aar.elapsedSec)} / {formatClock(aar.windowSec)}</strong>
        </div>
        <div className="ws-readout">
          <span>Actions recorded</span>
          <strong>{aar.timeline.filter((t: any) => t.kind === 'action').length}</strong>
        </div>
        <div className="ws-readout">
          <span>Safety interlocks</span>
          <strong>{aar.safetyViolations.length}</strong>
        </div>
      </div>

      <div className="ws-subhead">01 / PERFORMANCE BY EVALUATION AREA</div>
      <div className="ws-aar-grid">
        {aar.performance.map((item: any) => (
          <div key={item.area} className="ws-aar-area">
            <div className="ws-aar-area-head">
              <span>{item.label}</span>
              <strong>{item.score}</strong>
            </div>
            <div className="ws-aar-bar"><i style={{ width: `${item.score}%` }} /></div>
            <div className="ws-aar-note">{item.note}</div>
          </div>
        ))}
      </div>

      <div className="ws-subhead">02 / INDIVIDUAL RESPONDER REPORTS</div>
      <div className="ws-aar-people">
        {aar.individuals.map((person: any) => (
          <div key={person.playerId} className="ws-aar-person">
            <strong>{person.playerName}</strong>
            <span>{person.workstationsUsed?.length ? person.workstationsUsed.join(' / ') : 'No actions recorded'}</span>
            <small>{person.summary}</small>
          </div>
        ))}
      </div>

      {Array.isArray(aar.injectReviews) && aar.injectReviews.length > 0 && (
        <>
          <div className="ws-subhead">03 / INJECT RESPONSE REVIEW</div>
          <div className="ws-aar-people">
            {aar.injectReviews.map((review: any) => (
              <div key={review.id} className={`ws-aar-inject ${review.outcome === 'answered' ? 'answered' : ''}`}>
                <strong>[{review.time}] {review.kind === 'controller' ? 'Controller' : 'Scenario'} inject — {review.title}</strong>
                <small>{review.evaluationPrompt}</small>
                <small>{review.outcome === 'answered' ? 'Response recorded: ' : 'No response recorded: '}{review.detail}</small>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="ws-map-grid">
        <div className="ws-operation-step">
          <div className="ws-subhead" style={{ border: 'none', padding: 0, margin: 0 }}>04 / CRITICAL DECISION REVIEW</div>
          {aar.criticalDecisions.map((decision: any, idx: number) => (
            <div key={idx} className={`ws-aar-decision ${decision.outcome === 'satisfactory' ? 'good' : 'warn'}`}>
              <span>{decision.time}</span>
              <div><strong>{decision.title}</strong><small>{decision.detail}</small></div>
            </div>
          ))}
        </div>
        <div className="ws-operation-step">
          <div className="ws-subhead" style={{ border: 'none', padding: 0, margin: 0 }}>05 / IMPROVEMENT PLAN (CORRECTIVE ACTIONS)</div>
          {aar.correctiveActions.map((item: any, idx: number) => (
            <div key={idx} className="ws-aar-action">
              <strong>{item.area.replace('_', ' ').toUpperCase()}</strong>
              <small>{item.finding}</small>
              <small className="ws-aar-fix">Action: {item.action}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="ws-map-grid">
        <div className="ws-operation-step">
          <div className="ws-subhead" style={{ border: 'none', padding: 0, margin: 0 }}>06 / SAFETY VIOLATIONS & ERRORS</div>
          {aar.safetyViolations.length === 0 && aar.errors.length === 0 && (
            <small style={{ color: '#34d399' }}>No safety violations or rejected actions were recorded.</small>
          )}
          {aar.safetyViolations.map((text: string, idx: number) => (
            <div key={`s-${idx}`} className="ws-aar-finding bad">{text}</div>
          ))}
          {aar.errors.map((text: string, idx: number) => (
            <div key={`e-${idx}`} className="ws-aar-finding">{text}</div>
          ))}
        </div>
        <div className="ws-operation-step">
          <div className="ws-subhead" style={{ border: 'none', padding: 0, margin: 0 }}>07 / MISSED OPPORTUNITIES</div>
          {aar.missedOpportunities.length === 0 ? (
            <small style={{ color: '#34d399' }}>All tracked milestones were completed.</small>
          ) : (
            aar.missedOpportunities.map((text: string, idx: number) => (
              <div key={`m-${idx}`} className="ws-aar-finding warn">{text}</div>
            ))
          )}
        </div>
      </div>

      <div className="ws-subhead">08 / CHRONOLOGICAL INCIDENT TIMELINE</div>
      <div className="ws-terminal ws-aar-timeline">
        {aar.timeline.map((entry: any, idx: number) => (
          <div key={idx} className={`ws-aar-timeline-row level-${entry.severity}`}>
            <span>{entry.time}</span>
            <span>{entry.text}</span>
          </div>
        ))}
      </div>
    </section>
  );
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
  onControllerInject,
  onLeave,
}: MissionScreenProps) {
  const [soloActiveRole, setSoloActiveRole] = useState<LobbyRoleId>(roleId ?? 'engineer');
  const [multiActiveRole, setMultiActiveRole] = useState<LobbyRoleId | null>(null);
  const [viewMode, setViewMode] = useState<'field' | 'console'>('field');
  const draftStorageKey = fieldDraftStorageKey(roomCode, playerName);
  const [fieldDrafts, setFieldDrafts] = useState<FieldDrafts>(() => readFieldDrafts(draftStorageKey));
  const [fieldSoundEnabled, setFieldSoundEnabled] = useState(readFieldSoundPreference);
  const [commandFeedback, setCommandFeedback] = useState<FieldCommandFeedback | null>(null);
  const feedbackIdRef = useRef(0);

  useEffect(() => {
    writeFieldDrafts(draftStorageKey, fieldDrafts);
  }, [draftStorageKey, fieldDrafts]);

  const toggleFieldSound = () => {
    setFieldSoundEnabled((current) => {
      const next = !current;
      writeFieldSoundPreference(next);
      return next;
    });
  };

  const handleFieldCommand = (
    workstation: RoleId,
    targetId: string,
    operation: string,
    params?: Record<string, unknown>,
  ): Promise<SimCommandResult> => {
    const id = ++feedbackIdRef.current;
    const label = `${operation.replace(/_/g, ' ').toLowerCase()} · ${targetId}`;
    setCommandFeedback({
      id,
      role: workstation,
      targetId,
      operation,
      status: 'pending',
      message: `Sending ${label}...`,
    });
    let pending: Promise<SimCommandResult | void>;
    try {
      pending = Promise.resolve(onSimCommand(workstation, targetId, operation, params));
    } catch (err) {
      pending = Promise.reject(err);
    }
    return pending
      .then((result) => {
        const ok =
          !result || typeof result !== 'object' || !('ok' in result)
            ? true
            : Boolean((result as SimCommandResult).ok);
        const error =
          result && typeof result === 'object' && 'error' in result
            ? (result as SimCommandResult).error
            : '';
        const message = ok ? `Accepted · ${label}` : error || 'Operation rejected.';
        setCommandFeedback((current) =>
          current?.id === id ? { ...current, status: ok ? 'ok' : 'error', message } : current,
        );
        return { ok, error: ok ? undefined : message };
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Unable to complete request.';
        setCommandFeedback((current) =>
          current?.id === id ? { ...current, status: 'error', message } : current,
        );
        return { ok: false, error: message };
      });
  };
  const specialistRoles: LobbyRoleId[] = ['hacker', 'engineer', 'technician', 'strategist'];
  const assignedRoleIds = new Set(players.map((player) => player.roleId).filter(Boolean));
  const multiplayerRoles: LobbyRoleId[] =
    roleId === 'controller'
      ? ['controller']
      : roleId && specialistRoles.includes(roleId)
        ? [roleId, ...specialistRoles.filter((r) => r !== roleId && !assignedRoleIds.has(r))]
        : specialistRoles.filter((r) => !assignedRoleIds.has(r));
  const availableRoles: LobbyRoleId[] =
    mode === 'solo' ? [...specialistRoles, 'controller'] : multiplayerRoles;
  const activeRole: LobbyRoleId =
    mode === 'solo'
      ? soloActiveRole
      : multiActiveRole && availableRoles.includes(multiActiveRole)
        ? multiActiveRole
        : roleId ?? availableRoles[0] ?? 'engineer';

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

          <button
            type="button"
            className="secondary-button mission-leave-button"
            data-testid="button-save-leave"
            title="Your progress saves automatically. Resume from the main menu."
            onClick={onLeave}
          >
            <ArrowLeft size={13} />Save &amp; leave
          </button>
        </header>

        <section className="mission-heading">
          <div className="mission-heading-copy">
            <div className="eyebrow">Active crisis / {mission?.scenarioId?.replace(/_/g, ' ').toUpperCase() || 'DISTRICT RESPONSE'}</div>
            <h1>{ROLE_LABELS[activeRole]} {activeRole === 'controller' ? 'Console' : 'Workstation'}</h1>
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

        {availableRoles.length > 1 && (
          <div
            className="ws-role-switcher"
            role="tablist"
            aria-label={mode === 'solo' ? 'Solo specialist console switcher' : 'Available specialist consoles'}
          >
            {availableRoles.map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={activeRole === r}
                className={`ws-role-tab ${activeRole === r ? 'is-active' : ''}`}
                title={mode === 'multiplayer' && r === roleId ? 'Your assigned role' : undefined}
                onClick={() => (mode === 'solo' ? setSoloActiveRole(r) : setMultiActiveRole(r))}
              >
                <Terminal size={13} />
                {ROLE_LABELS[r]}
              </button>
            ))}
          </div>
        )}

        {activeRole !== 'controller' && (
          <div className="mission-view-toggle" role="tablist" aria-label="Station view">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'field'}
              data-testid="button-view-field"
              onClick={() => setViewMode('field')}
            >
              <Eye size={13} />Field view (FPV)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'console'}
              data-testid="button-view-console"
              onClick={() => setViewMode('console')}
            >
              <Monitor size={13} />Control console
            </button>
          </div>
        )}

        {actionError && (
          <div className="ws-error-banner" role="alert">
            <AlertTriangle size={15} />
            <span>{actionError}</span>
          </div>
        )}

        {mission?.phase === 'complete' && mission?.aar && (
          <AfterActionReportView aar={mission.aar} />
        )}

        <div className="mission-workspace">
          <div className="mission-workstation-host">
            {viewMode === 'field' && activeRole !== 'controller' ? (
              <FirstPersonView
                role={activeRole}
                crisis={crisis}
                simulation={simulation}
                disabled={disabled}
                onSimCommand={handleFieldCommand}
                drafts={fieldDrafts}
                onDraftsChange={setFieldDrafts}
                soundEnabled={fieldSoundEnabled}
                onToggleSound={toggleFieldSound}
                commandFeedback={commandFeedback?.role === activeRole ? commandFeedback : null}
                onDismissFeedback={() => setCommandFeedback(null)}
              />
            ) : (
              <div className="mission-console-view" data-testid="console-view">
                {activeRole === 'hacker' && (
                  <HackerWorkstation
                    crisis={crisis}
                    simulation={simulation}
                    disabled={disabled}
                    onSimCommand={onSimCommand}
                    commandDraft={fieldDrafts.hacker.cliInput}
                    onCommandDraftChange={(value) =>
                      setFieldDrafts((prev) => ({ ...prev, hacker: { ...prev.hacker, cliInput: value } }))
                    }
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
                {activeRole === 'controller' && (
                  <ControllerWorkstation
                    mission={mission}
                    simulation={simulation}
                    disabled={disabled}
                    actionPending={actionPending}
                    onControllerInject={onControllerInject}
                  />
                )}
              </div>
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
          <span>Real-time multi-domain telemetry synchronized at 1 Hz · Progress saves automatically</span>
        </footer>
      </div>
    </main>
  );
}
