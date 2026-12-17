import { Component, createContext, type ErrorInfo, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { useLocation, useParams, Route, Switch, Router as WouterRouter } from 'wouter';
import {
  Activity, ArrowLeft, Bolt, Check, ChevronRight,
  Copy, DoorOpen, Info, LockKeyhole, Radio, RotateCcw, Settings2, ShieldAlert, ShieldCheck,
  Signal, Users, X, Zap,
} from 'lucide-react';
import MissionScreen from './MissionScreen';
import { clearFieldDrafts, fieldDraftStorageKey } from './workstation-shared';
import { ClassroomNetworkGraphic, GridMapImage, ScenarioImage } from './graphics';
import type {
  OperationConfig,
  OperationRole,
  RoomState,
  ScenarioDefinition,
  ScenarioId,
} from './mission-types';

class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: '' };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected interface error' };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught:', error, info);
  }
  componentDidUpdate(prevProps: { resetKey?: string }) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 32, color: '#f1f7fa', background: '#070b0e', minHeight: '100vh', fontFamily: 'sans-serif' }}>
          <h2>Command Interface Interrupted</h2>
          <p style={{ color: '#9cb0bc', marginTop: 8 }}>{this.state.message}</p>
          <button type="button" onClick={() => this.setState({ hasError: false, message: '' })} style={{ marginTop: 16, padding: '8px 16px', background: '#00cfe8', color: '#041017', border: 'none', borderRadius: 6, fontWeight: 700, cursor: 'pointer' }}>
            Recover Interface
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function NotFound() {
  const [, setLocation] = useLocation();
  return (
    <div style={{ padding: 48, textAlign: 'center', color: '#f1f7fa', background: '#070b0e', minHeight: '100vh', fontFamily: 'sans-serif' }}>
      <h1>404 — Channel Not Found</h1>
      <button type="button" onClick={() => setLocation('/')} style={{ marginTop: 16, padding: '8px 16px', background: '#00cfe8', color: '#041017', border: 'none', borderRadius: 6, fontWeight: 700, cursor: 'pointer' }}>
        Return to Command
      </button>
    </div>
  );
}
function TooltipProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function Toaster() {
  return null;
}

type SetupAck = { ok: true; room: RoomState; playerId: string; reconnectToken: string } | { ok: false; error: string };
type RoomAck = { ok: true; room: RoomState } | { ok: false; error: string };
type StoredSession = { roomCode: string; playerId: string; reconnectToken: string; playerName: string };
type SavedExercise = {
  roomCode: string;
  playerId: string;
  reconnectToken: string;
  playerName: string;
  mode: 'multiplayer' | 'solo';
  scenarioId: ScenarioId;
  phase: 'active' | 'complete';
  elapsedSeconds: number;
  remainingSeconds: number;
  roleId: OperationRole['id'] | null;
  savedAt: number;
};
type DesktopLanAddress = {
  interfaceName: string;
  address: string;
  url: string | null;
};
type DesktopNetworkStatus = {
  lanEnabled: boolean;
  configured: boolean;
  restartRequired: boolean;
  bindAddress: string;
  port: number;
  localUrl: string | null;
  lanIp: string | null;
  lanUrl: string | null;
  lanAddresses?: DesktopLanAddress[];
  accessCode: string | null;
};
type DesktopBridge = {
  getNetworkStatus: () => Promise<DesktopNetworkStatus>;
  setLanMode: (enabled: boolean) => Promise<DesktopNetworkStatus>;
  restartApp: () => Promise<{ ok: boolean }>;
  getSavedExercises?: () => unknown;
  setSavedExercises?: (exercises: SavedExercise[]) => boolean;
};
declare global {
  interface Window {
    blackoutDesktop?: DesktopBridge;
  }
}
type GameContextValue = {
  socket: Socket | null;
  connected: boolean;
  room: RoomState | null;
  playerId: string;
  config?: OperationConfig;
  configLoading: boolean;
  configError: boolean;
  health?: { status: string };
  healthLoading: boolean;
  healthError: boolean;
  restoringSession: boolean;
  savedExercises: SavedExercise[];
  resumeExercise: (entry: SavedExercise) => Promise<RoomState>;
  discardExercise: (entry: SavedExercise) => Promise<void>;
  error: string;
  setError: (message: string) => void;
  setupRoom: (event: 'create_room' | 'join_room' | 'join_solo', payload: Record<string, unknown>) => Promise<RoomState>;
  emitRoomAction: (event: 'select_role' | 'start_operation' | 'sim_command' | 'controller_inject' | 'leave_room', payload: Record<string, unknown>) => Promise<RoomState | null>;
  clearSession: () => void;
};
const queryClient = new QueryClient();
const SESSION_KEY = 'blackout-protocol-session';
const SAVED_EXERCISES_KEY = 'blackout-protocol-saved-exercises';
const MAX_SAVED_EXERCISES = 20;
const GameContext = createContext<GameContextValue | null>(null);

function useGetOperationConfig() {
  return useQuery({
    queryKey: ['operationConfig'],
    queryFn: async () => {
      const res = await fetch('/api/operation/config');
      if (!res.ok) throw new Error('Failed to load operation config');
      return res.json() as Promise<OperationConfig>;
    },
  });
}

function useHealthCheck(options?: { query?: { refetchInterval?: number; retry?: boolean } }) {
  return useQuery({
    queryKey: ['healthz'],
    queryFn: async () => {
      const res = await fetch('/api/healthz');
      if (!res.ok) throw new Error('Health check failed');
      return res.json() as Promise<{
        status: string;
        lanIp?: string;
        lanUrl?: string;
        opsError?: string | null;
      }>;
    },
    refetchInterval: options?.query?.refetchInterval ?? 10000,
    retry: options?.query?.retry ?? false,
  });
}

function useGame() {
  const value = useContext(GameContext);
  if (!value) throw new Error('Game context unavailable');
  return value;
}

function readSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) as StoredSession : null;
  } catch {
    return null;
  }
}

const SAVED_ROLE_IDS: Array<OperationRole['id']> = ['hacker', 'engineer', 'technician', 'strategist', 'controller'];

function sanitizeSavedExercise(raw: unknown): SavedExercise | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const text = (key: string) => (typeof value[key] === 'string' ? (value[key] as string).trim() : '');
  const roomCode = text('roomCode').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const playerId = text('playerId').slice(0, 80);
  const reconnectToken = text('reconnectToken').slice(0, 128);
  const scenarioId = text('scenarioId') as ScenarioId;
  const mode = value.mode === 'solo' || value.mode === 'multiplayer' ? value.mode : null;
  if (!roomCode || !playerId || !reconnectToken || !mode || !scenarioId) return null;
  const seconds = (key: string) => (Number.isFinite(Number(value[key])) ? Math.max(0, Math.floor(Number(value[key]))) : 0);
  return {
    roomCode,
    playerId,
    reconnectToken,
    playerName: text('playerName').slice(0, 48) || 'Responder',
    mode,
    scenarioId,
    phase: value.phase === 'complete' ? 'complete' : 'active',
    elapsedSeconds: seconds('elapsedSeconds'),
    remainingSeconds: seconds('remainingSeconds'),
    roleId: SAVED_ROLE_IDS.includes(value.roleId as OperationRole['id']) ? (value.roleId as OperationRole['id']) : null,
    savedAt: seconds('savedAt'),
  };
}

function withoutSavedExercise(list: SavedExercise[], roomCode: string, playerId: string): SavedExercise[] {
  return list.filter((item) => !(item.roomCode === roomCode && item.playerId === playerId));
}

function mergeSavedExercises(lists: SavedExercise[][]): SavedExercise[] {
  const byKey = new Map<string, SavedExercise>();
  for (const list of lists) {
    for (const entry of list) {
      const key = `${entry.roomCode}:${entry.playerId}`;
      const existing = byKey.get(key);
      if (!existing || entry.savedAt >= existing.savedAt) byKey.set(key, entry);
    }
  }
  return [...byKey.values()].sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_SAVED_EXERCISES);
}

function readSavedExercises(): SavedExercise[] {
  let local: SavedExercise[] = [];
  try {
    const raw = localStorage.getItem(SAVED_EXERCISES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      local = parsed.map(sanitizeSavedExercise).filter((entry): entry is SavedExercise => entry !== null);
    }
  } catch {
    // Ignore unreadable local data.
  }
  let desktop: SavedExercise[] = [];
  try {
    const raw = window.blackoutDesktop?.getSavedExercises?.();
    if (Array.isArray(raw)) {
      desktop = raw.map(sanitizeSavedExercise).filter((entry): entry is SavedExercise => entry !== null);
    }
  } catch {
    // The desktop store is optional.
  }
  return mergeSavedExercises([local, desktop]);
}

function writeSavedExercises(list: SavedExercise[]): SavedExercise[] {
  const normalized = mergeSavedExercises([list]);
  try {
    localStorage.setItem(SAVED_EXERCISES_KEY, JSON.stringify(normalized));
  } catch {
    // Local storage may be unavailable.
  }
  try {
    window.blackoutDesktop?.setSavedExercises?.(normalized);
  } catch {
    // The desktop store is optional.
  }
  return normalized;
}

function upsertSavedExercise(list: SavedExercise[], room: RoomState, session: StoredSession): SavedExercise[] {
  if (!room.mission) return list;
  const self = room.players.find((player) => player.id === session.playerId);
  const entry: SavedExercise = {
    roomCode: room.roomCode,
    playerId: session.playerId,
    reconnectToken: session.reconnectToken,
    playerName: self?.name ?? session.playerName,
    mode: room.mode,
    scenarioId: room.mission.scenarioId,
    phase: room.mission.phase,
    elapsedSeconds: room.mission.elapsedSeconds,
    remainingSeconds: room.mission.remainingSeconds,
    roleId: self?.roleId ?? null,
    savedAt: Date.now(),
  };
  const remaining = list.filter((item) => !(item.roomCode === entry.roomCode && item.playerId === entry.playerId));
  return mergeSavedExercises([[entry, ...remaining]]);
}

function formatSavedClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function GameProvider({ children }: { children: ReactNode }) {
  const { data: config, isLoading: configLoading, isError: configError } = useGetOperationConfig();
  const { data: health, isLoading: healthLoading, isError: healthError } = useHealthCheck();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [playerId, setPlayerId] = useState('');
  const [error, setError] = useState('');
  const [restoringSession, setRestoringSession] = useState(() => !!readSession());
  const [savedExercises, setSavedExercises] = useState<SavedExercise[]>(() => readSavedExercises());
  const [location, setLocation] = useLocation();
  const activeRoomRef = useRef<RoomState | null>(null);
  const connectedRef = useRef(false);
  const locationRef = useRef(location);
  const savedExercisesRef = useRef<SavedExercise[]>(savedExercises);
  activeRoomRef.current = room;
  connectedRef.current = connected;
  locationRef.current = location;

  const updateSavedExercises = useCallback((next: SavedExercise[]) => {
    const normalized = writeSavedExercises(next);
    savedExercisesRef.current = normalized;
    setSavedExercises(normalized);
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    setRoom(null);
    setPlayerId('');
  }, []);

  const recordSavedExercise = useCallback((roomState: RoomState, session: StoredSession) => {
    if (!roomState.mission) return;
    updateSavedExercises(upsertSavedExercise(savedExercisesRef.current, roomState, session));
  }, [updateSavedExercises]);

  const applySession = useCallback((ack: Extract<SetupAck, { ok: true }>) => {
    const prior = readSession();
    const session: StoredSession = {
      roomCode: ack.room.roomCode,
      playerId: ack.playerId,
      reconnectToken: ack.reconnectToken,
      playerName: prior?.playerName ?? ack.room.players.find((p) => p.id === ack.playerId)?.name ?? 'Responder',
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    setPlayerId(ack.playerId);
    setRoom(ack.room);
    setError('');
    setRestoringSession(false);
    if (ack.room.mission) recordSavedExercise(ack.room, session);
    if (locationRef.current !== `/lobby/${ack.room.roomCode}`) setLocation(`/lobby/${ack.room.roomCode}`);
  }, [recordSavedExercise, setLocation]);

  useEffect(() => {
    const client = io(window.location.origin, { path: '/socket.io', reconnection: true });
    setSocket(client);
    const onConnect = () => {
      setConnected(true);
      setError('');
      const session = readSession();
      if (!session) {
        setRestoringSession(false);
        return;
      }
      setRestoringSession(true);
      client.emit('reconnect_player', {
        roomCode: session.roomCode,
        playerId: session.playerId,
        reconnectToken: session.reconnectToken,
      }, (ack: SetupAck) => {
        if (ack?.ok) applySession(ack);
        else {
          setError(ack?.error || 'Reconnection could not be completed.');
          clearSession();
          updateSavedExercises(withoutSavedExercise(savedExercisesRef.current, session.roomCode, session.playerId));
        }
        setRestoringSession(false);
      });
    };
    const onDisconnect = () => setConnected(false);
    const onRoomUpdate = (incoming: RoomState) => {
      if (!incoming || typeof incoming.roomCode !== 'string') return;
      const active = activeRoomRef.current;
      const session = readSession();
      if (incoming.roomCode === active?.roomCode || incoming.roomCode === session?.roomCode) {
        setRoom(incoming);
        if (session && incoming.roomCode === session.roomCode) recordSavedExercise(incoming, session);
      }
    };
    client.on('connect', onConnect);
    client.on('disconnect', onDisconnect);
    client.on('room_update', onRoomUpdate);
    return () => {
      client.off('connect', onConnect);
      client.off('disconnect', onDisconnect);
      client.off('room_update', onRoomUpdate);
      client.disconnect();
    };
  }, [applySession, clearSession, recordSavedExercise, updateSavedExercises]);

  const setupRoom = useCallback((event: 'create_room' | 'join_room' | 'join_solo', payload: Record<string, unknown>) => {
    return new Promise<RoomState>((resolve, reject) => {
      if (!socket || !connectedRef.current) {
        reject(new Error('Connection unavailable. Reconnect to command before continuing.'));
        return;
      }
      const saved = readSession();
      const resumeSavedSession = event === 'join_room'
        && typeof payload.roomCode === 'string'
        && saved?.roomCode === payload.roomCode.trim().toUpperCase();
      socket.emit(event, {
        ...payload,
        ...(resumeSavedSession && saved?.playerId ? { playerId: saved.playerId } : {}),
        ...(resumeSavedSession && saved?.reconnectToken ? { reconnectToken: saved.reconnectToken } : {}),
      }, (ack: SetupAck) => {
        if (!ack?.ok) {
          reject(new Error(ack?.error || 'The server rejected this operation.'));
          return;
        }
        const name = typeof payload.playerName === 'string' ? payload.playerName : 'Responder';
        const session: StoredSession = {
          roomCode: ack.room.roomCode,
          playerId: ack.playerId,
          reconnectToken: ack.reconnectToken,
          playerName: name,
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        setPlayerId(ack.playerId);
        setRoom(ack.room);
        setError('');
        if (ack.room.mission) recordSavedExercise(ack.room, session);
        resolve(ack.room);
        setLocation(`/lobby/${ack.room.roomCode}`);
      });
    });
  }, [socket, setLocation, recordSavedExercise]);

  const emitRoomAction = useCallback((event: 'select_role' | 'start_operation' | 'sim_command' | 'controller_inject' | 'leave_room', payload: Record<string, unknown>) => {
    return new Promise<RoomState | null>((resolve, reject) => {
      if (!socket || !connectedRef.current) {
        reject(new Error('Connection lost. Your selection will be available when reconnected.'));
        return;
      }
      socket.emit(event, payload, (ack: RoomAck) => {
        if (!ack?.ok) {
          reject(new Error(ack?.error || 'The server rejected this operation.'));
          return;
        }
        if (event === 'leave_room') {
          const currentRoom = activeRoomRef.current;
          const session = readSession();
          if (currentRoom?.mission && session && currentRoom.roomCode === session.roomCode) {
            recordSavedExercise(currentRoom, session);
          }
          setRoom(null);
          setPlayerId('');
          localStorage.removeItem(SESSION_KEY);
          setLocation('/');
          resolve(null);
          return;
        }
        setRoom(ack.room);
        setError('');
        resolve(ack.room);
      });
    });
  }, [socket, setLocation, recordSavedExercise]);

  const discardExercise = useCallback((entry: SavedExercise) => {
    return new Promise<void>((resolve, reject) => {
      if (!socket || !connectedRef.current) {
        reject(new Error('Connection unavailable. Reconnect to command before continuing.'));
        return;
      }
      socket.emit('discard_exercise', {
        roomCode: entry.roomCode,
        playerId: entry.playerId,
        reconnectToken: entry.reconnectToken,
      }, (ack: { ok: true } | { ok: false; error: string }) => {
        updateSavedExercises(withoutSavedExercise(savedExercisesRef.current, entry.roomCode, entry.playerId));
        if (!ack?.ok) {
          reject(new Error(ack?.error || 'Saved exercise could not be discarded.'));
          return;
        }
        clearFieldDrafts(fieldDraftStorageKey(entry.roomCode, entry.playerName));
        const session = readSession();
        if (session && session.roomCode === entry.roomCode && session.playerId === entry.playerId) {
          clearSession();
        }
        resolve();
      });
    });
  }, [socket, clearSession, updateSavedExercises]);

  const resumeExercise = useCallback((entry: SavedExercise) => {
    return new Promise<RoomState>((resolve, reject) => {
      if (!socket || !connectedRef.current) {
        reject(new Error('Connection unavailable. Reconnect to command before continuing.'));
        return;
      }
      const currentRoom = activeRoomRef.current;
      const currentSession = readSession();
      if (currentRoom?.mission && currentRoom.roomCode !== entry.roomCode && currentSession?.roomCode === currentRoom.roomCode) {
        recordSavedExercise(currentRoom, currentSession);
      }
      socket.emit('reconnect_player', {
        roomCode: entry.roomCode,
        playerId: entry.playerId,
        reconnectToken: entry.reconnectToken,
      }, (ack: SetupAck) => {
        if (!ack?.ok) {
          updateSavedExercises(withoutSavedExercise(savedExercisesRef.current, entry.roomCode, entry.playerId));
          reject(new Error(ack?.error || 'Saved exercise could not be resumed.'));
          return;
        }
        const self = ack.room.players.find((player) => player.id === ack.playerId);
        const session: StoredSession = {
          roomCode: ack.room.roomCode,
          playerId: ack.playerId,
          reconnectToken: ack.reconnectToken,
          playerName: self?.name ?? entry.playerName,
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        setPlayerId(ack.playerId);
        setRoom(ack.room);
        setError('');
        if (ack.room.mission) recordSavedExercise(ack.room, session);
        setLocation(`/lobby/${ack.room.roomCode}`);
        resolve(ack.room);
      });
    });
  }, [socket, setLocation, recordSavedExercise, updateSavedExercises]);

  const value = useMemo<GameContextValue>(() => ({
    socket, connected, room, playerId, config, configLoading, configError, health, healthLoading, healthError, restoringSession,
    savedExercises, resumeExercise, discardExercise,
    error, setError, setupRoom, emitRoomAction, clearSession,
  }), [socket, connected, room, playerId, config, configLoading, configError, health, healthLoading, healthError, restoringSession, savedExercises, resumeExercise, discardExercise, error, setupRoom, emitRoomAction, clearSession]);

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

function Wordmark() {
  return <div className="brand" aria-label="Blackout Protocol">
    <div className="brand-mark"><Bolt size={16} strokeWidth={2.2} /></div>
    <div><div className="brand-name">BLACKOUT PROTOCOL</div><div className="brand-sub">CIVIL RESPONSE NETWORK</div></div>
  </div>;
}

function TopBar() {
  const game = useGame();
  const queryClient = useQueryClient();
  return <header className="topbar">
    <Wordmark />
    <div className="topbar-right">
      <span><i className={`health-dot ${game.healthError ? 'off' : ''}`} />{game.healthLoading ? 'CHECKING UPLINK' : game.healthError ? 'UPLINK DEGRADED' : `UPLINK ${game.health?.status?.toUpperCase() ?? 'ONLINE'}`}</span>
      {game.healthError && <button className="text-button" data-testid="button-retry-health" onClick={() => void queryClient.invalidateQueries({ queryKey: ['healthz'] })}>Retry</button>}
      <span className="build-label">FIELD SYSTEM / 01.08</span>
    </div>
  </header>;
}

type DialogName = 'create' | 'join' | 'solo' | 'help' | 'settings' | null;
function MainMenu() {
  const game = useGame();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<DialogName>(null);
  const [playerName, setPlayerName] = useState(() => localStorage.getItem('blackout-player-name') ?? '');
  const [roomCode, setRoomCode] = useState('');
  const [capacity, setCapacity] = useState(4);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resumeError, setResumeError] = useState('');
  const [resumingKey, setResumingKey] = useState('');
  const [discardingKey, setDiscardingKey] = useState('');
  const resumeSavedExercise = async (entry: SavedExercise) => {
    const key = `${entry.roomCode}:${entry.playerId}`;
    setResumeError('');
    setResumingKey(key);
    try {
      await game.resumeExercise(entry);
      setDialog(null);
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : 'Saved exercise could not be resumed.');
    } finally {
      setResumingKey('');
    }
  };
  const discardSavedExercise = async (entry: SavedExercise) => {
    const key = `${entry.roomCode}:${entry.playerId}`;
    setResumeError('');
    setDiscardingKey(key);
    try {
      await game.discardExercise(entry);
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : 'Saved exercise could not be discarded.');
    } finally {
      setDiscardingKey('');
    }
  };
  const openDialog = (name: DialogName) => {
    setFormError('');
    setDialog(name);
  };
  const normalizedName = playerName.trim();
  const submitSetup = async (event: 'create_room' | 'join_room' | 'join_solo') => {
    if (!normalizedName) {
      setFormError('Enter a callsign before connecting.');
      return;
    }
    setBusy(true);
    setFormError('');
    localStorage.setItem('blackout-player-name', normalizedName);
    try {
      if (event === 'create_room') await game.setupRoom(event, { playerName: normalizedName, maxPlayers: capacity as 2 | 3 | 4 });
      else if (event === 'join_room') await game.setupRoom(event, { roomCode: roomCode.trim().toUpperCase(), playerName: normalizedName });
      else await game.setupRoom(event, { playerName: normalizedName });
      setDialog(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to establish operation.');
    } finally {
      setBusy(false);
    }
  };
  const configReady = !game.configLoading && !game.configError && !!game.config;

  return <main className="command-shell">
    <div className="gridwash" />
    <div className="shell-inner">
      <TopBar />
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Emergency response / Metro district 07</div>
          <h1>Restore<span>the grid.</span></h1>
          <p className="hero-desc">A city-wide power failure has severed critical infrastructure. Assemble a response unit, assign your specialists, and bring the system back online.</p>
          <div className="hero-note"><ShieldAlert size={16} /> Incident level <strong style={{ color: '#d95760', fontWeight: 600 }}>critical</strong><span>—</span> coordination required</div>
        </div>
        <div className="city-panel" role="img" aria-label="Aerial night view of a city power grid with a hospital complex, live cyan feeders, and one faulted sector in red">
          <GridMapImage />
          <span className="map-label">GRID SCHEMATIC // LIVE</span>
          <span className="map-coords">40°42'51.2"N / 74°00'21.8"W</span>
          <span className="map-signal"><i />SIGNAL UNSTABLE</span>
          <div className="map-caption"><i /> NORTH GRID / POWER LOSS <span style={{ color: '#71838b' }}>— 63% OFFLINE</span></div>
        </div>
      </section>

      {game.configLoading && <div className="status-banner" data-testid="status-config-loading"><div className="skeleton" />Loading operation parameters</div>}
      {game.configError && <div className="status-banner error" data-testid="status-config-error"><ShieldAlert size={15} />Operation parameters unavailable.<button className="text-button" data-testid="button-retry-config" onClick={() => void queryClient.invalidateQueries({ queryKey: ['operationConfig'] })}>Retry</button></div>}
      <section className="action-area" aria-label="Operation setup">
        <div className="action-card">
          <Radio className="card-icon" size={19} />
          <div className="eyebrow">Command / 01</div><h2>Create a response room</h2><p>Establish a private channel and invite your team.</p>
          <button className="card-trigger" aria-label="Create a response room" data-testid="button-open-create" onClick={() => openDialog('create')} disabled={!configReady} />
        </div>
        <div className="action-card">
          <DoorOpen className="card-icon" size={19} />
          <div className="eyebrow">Join / 02</div><h2>Join an operation</h2><p>Enter an active room code to deploy with a crew.</p>
          <button className="card-trigger" aria-label="Join an operation" data-testid="button-open-join" onClick={() => openDialog('join')} disabled={!configReady} />
        </div>
        <div className="action-card">
          <Activity className="card-icon" size={19} />
          <div className="eyebrow">Solo / 03</div><h2>Run solo response</h2><p>Open a single-operator briefing and choose your specialty.</p>
          <button className="card-trigger" aria-label="Run solo response" data-testid="button-start-solo" onClick={() => openDialog('solo')} disabled={!configReady || busy} />
        </div>
      </section>
      {resumeError && <div className="status-banner error" style={{ marginTop: 16 }} data-testid="text-resume-error"><ShieldAlert size={15} />{resumeError}</div>}
      {game.savedExercises.length > 0 && (
        <section className="saved-exercises" aria-label="Saved exercises" data-testid="saved-exercises">
          <div className="saved-exercises-head">
            <div>
              <div className="eyebrow">Continue / saved on this station</div>
              <h2>Saved exercises</h2>
            </div>
            <span className="capacity">{game.savedExercises.length} SAVED</span>
          </div>
          <div className="saved-exercise-list">
            {game.savedExercises.map((entry) => {
              const scenarioName = game.config?.scenarios.find((scenario) => scenario.id === entry.scenarioId)?.name ?? entry.scenarioId.replace(/_/g, ' ');
              const roleName = entry.roleId ? game.config?.roles.find((role) => role.id === entry.roleId)?.name ?? entry.roleId : 'Role unassigned';
              const totalSeconds = entry.elapsedSeconds + entry.remainingSeconds;
              const key = `${entry.roomCode}:${entry.playerId}`;
              return (
                <article className="saved-exercise-row" key={key} data-testid={`saved-exercise-${entry.roomCode}`}>
                  <div className="saved-exercise-copy">
                    <div className="saved-exercise-meta">
                      <span>{entry.mode === 'solo' ? 'Solo' : 'Multiplayer'}</span>
                      <span>{entry.phase === 'complete' ? 'Complete · AAR ready' : 'In progress'}</span>
                      <span>Channel {entry.roomCode}</span>
                    </div>
                    <h3>{scenarioName}</h3>
                    <p>{entry.playerName} · {roleName}</p>
                    <div className="saved-exercise-clock">
                      {formatSavedClock(entry.elapsedSeconds)} / {formatSavedClock(totalSeconds)} elapsed
                    </div>
                  </div>
                  <div className="saved-exercise-actions">
                    <button
                      type="button"
                      className="primary-button"
                      data-testid={`button-resume-exercise-${entry.roomCode}`}
                      onClick={() => void resumeSavedExercise(entry)}
                      disabled={!game.connected || resumingKey === key || discardingKey === key}
                    >
                      <RotateCcw size={15} />
                      {resumingKey === key ? 'Resuming…' : 'Resume exercise'}
                    </button>
                    <button
                      type="button"
                      className="danger-button"
                      data-testid={`button-discard-exercise-${entry.roomCode}`}
                      onClick={() => void discardSavedExercise(entry)}
                      disabled={!game.connected || discardingKey === key || resumingKey === key}
                    >
                      {discardingKey === key ? 'Discarding…' : 'Discard'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
      <footer className="footer-line">
        <span>Coordination makes the difference.</span>
        <div className="footer-links">
          <button className="text-button" data-testid="button-open-help" onClick={() => openDialog('help')}>Field guide</button>
          <button className="text-button" data-testid="button-open-settings" onClick={() => openDialog('settings')}>System settings</button>
          <span>Protocol v. 4.2.1</span>
        </div>
      </footer>
    </div>

    {dialog && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setDialog(null); }}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <div className="dialog-head">
          <div><div className="eyebrow">{dialog === 'create' ? 'New channel' : dialog === 'join' ? 'Channel access' : dialog === 'solo' ? 'Single operator' : dialog === 'help' ? 'Field reference' : 'System controls'}</div>
            <h2 id="dialog-title">{dialog === 'create' ? 'Establish response' : dialog === 'join' ? 'Join operation' : dialog === 'solo' ? 'Solo response' : dialog === 'help' ? 'Field guide' : 'Settings'}</h2></div>
          <button className="close-button" data-testid="button-close-dialog" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={17} /></button>
        </div>
        {dialog === 'create' && <>
          <label className="field-label" htmlFor="callsign-create">Responder callsign</label>
          <input id="callsign-create" className="field" data-testid="input-callsign-create" maxLength={24} placeholder="e.g. Northstar" value={playerName} onChange={(e) => setPlayerName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submitSetup('create_room'); }} />
          <div className="field-label">Unit capacity</div>
          <div className="segmented" role="group" aria-label="Unit capacity">
            {[2, 3, 4].map((n) => <button key={n} type="button" className={`segment ${capacity === n ? 'active' : ''}`} data-testid={`button-capacity-${n}`} onClick={() => setCapacity(n)} disabled={!!game.config && (n > game.config.maximumPlayers || n < game.config.minimumPlayers)}>{n} OPERATORS</button>)}
          </div>
          {game.config && <div className="room-meta">Operations support {game.config.minimumPlayers}–{game.config.maximumPlayers} responders · {game.config.roomCodeLength}-character access code</div>}
          {formError && <div className="form-error" data-testid="text-setup-error">{formError}</div>}
          <button className="primary-button full-button" data-testid="button-create-room" onClick={() => void submitSetup('create_room')} disabled={busy || !game.connected}><Radio size={15} />{busy ? 'Establishing channel…' : 'Create multiplayer room'}<ChevronRight size={15} /></button>
          <button className="secondary-button full-button" style={{ marginTop: 9 }} data-testid="button-create-solo" onClick={() => void submitSetup('join_solo')} disabled={busy || !game.connected}><Activity size={15} />{busy ? 'Connecting…' : 'Create solo lobby'}</button>
        </>}
        {dialog === 'solo' && <>
          <p className="help-copy">Open a private single-operator channel. You can choose a specialty in the synchronized lobby before authorizing the operation.</p>
          <label className="field-label" htmlFor="callsign-solo">Responder callsign</label>
          <input id="callsign-solo" className="field" data-testid="input-callsign-solo" maxLength={24} placeholder="e.g. Northstar" value={playerName} onChange={(e) => setPlayerName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submitSetup('join_solo'); }} />
          {formError && <div className="form-error" data-testid="text-setup-error">{formError}</div>}
          <button className="primary-button full-button" data-testid="button-confirm-solo" onClick={() => void submitSetup('join_solo')} disabled={busy || !game.connected}><Activity size={15} />{busy ? 'Connecting…' : 'Create solo lobby'}<ChevronRight size={15} /></button>
        </>}
        {dialog === 'join' && <>
          <label className="field-label" htmlFor="callsign-join">Responder callsign</label>
          <input id="callsign-join" className="field" data-testid="input-callsign-join" maxLength={24} placeholder="e.g. Northstar" value={playerName} onChange={(e) => setPlayerName(e.target.value)} />
          <label className="field-label" htmlFor="room-code">Operation room code</label>
          <input id="room-code" className="field" data-testid="input-room-code" maxLength={game.config?.roomCodeLength ?? 8} placeholder="ENTER ACCESS CODE" value={roomCode} onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') void submitSetup('join_room'); }} />
          {game.config && <div className="room-meta">Code must contain {game.config.roomCodeLength} characters.</div>}
          {formError && <div className="form-error" data-testid="text-setup-error">{formError}</div>}
          <button className="primary-button full-button" data-testid="button-join-room" onClick={() => void submitSetup('join_room')} disabled={busy || !game.connected || !roomCode.trim()}><DoorOpen size={15} />{busy ? 'Requesting access…' : 'Connect to room'}<ChevronRight size={15} /></button>
        </>}
        {dialog === 'help' && <div className="help-copy">
          <p>BLACKOUT PROTOCOL is a cooperative coordination exercise. Your crew works as emergency responders during a city power crisis.</p>
          <div className="help-step"><span className="step-number">01</span><div><strong>Assemble a unit</strong><span>Create a room and share the access code, or join a crew already on the channel.</span></div></div>
          <div className="help-step"><span className="step-number">02</span><div><strong>Assign specialists</strong><span>Each responder selects one available role. A role can only be held by one person at a time.</span></div></div>
          <div className="help-step"><span className="step-number">03</span><div><strong>Confirm readiness</strong><span>The host can begin once the minimum connected crew is present. A solo channel can begin with its operator.</span></div></div>
          <div className="status-banner"><Info size={15} />After deployment, coordinate rotations to reconnect four critical city systems.</div>
        </div>}
        {dialog === 'settings' && <SettingsPanel />}
      </section>
    </div>}
  </main>;
}

function SettingsPanel() {
  const [reduceMotion, setReduceMotion] = useState(() => localStorage.getItem('blackout-motion') === 'reduced');
  const desktop = window.blackoutDesktop;
  const [network, setNetwork] = useState<DesktopNetworkStatus | null>(null);
  const [networkError, setNetworkError] = useState('');
  const [networkBusy, setNetworkBusy] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const copyTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    document.documentElement.dataset.motion = reduceMotion ? 'reduced' : 'full';
  }, [reduceMotion]);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    void desktop.getNetworkStatus()
      .then((status) => { if (!cancelled) setNetwork(status); })
      .catch(() => { if (!cancelled) setNetworkError('Could not read the classroom network setting.'); });
    return () => { cancelled = true; };
  }, [desktop]);
  const toggleMotion = () => {
    const next = !reduceMotion;
    setReduceMotion(next);
    localStorage.setItem('blackout-motion', next ? 'reduced' : 'full');
  };
  const applyLanMode = async (enabled: boolean) => {
    if (!desktop) return;
    setNetworkBusy(true);
    setNetworkError('');
    try {
      setNetwork(await desktop.setLanMode(enabled));
    } catch {
      setNetworkError('Could not save the classroom network setting.');
    } finally {
      setNetworkBusy(false);
    }
  };
  const restartApp = async () => {
    if (!desktop) return;
    setNetworkError('');
    try {
      await desktop.restartApp();
    } catch {
      setNetworkError('Restart the app manually to apply the setting.');
    }
  };
  const copyValue = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setNetworkError('Clipboard access is unavailable. Select the text to copy it manually.');
    }
  };
  return <div>
    <p className="help-copy">Local interface preferences for this command station.</p>
    <div className="help-step"><Settings2 size={16} color="#00cfe8" /><div style={{ flex: 1 }}><strong>Reduced motion</strong><span>Use a quieter transition profile on this device.</span></div><button className={`segment ${reduceMotion ? 'active' : ''}`} aria-pressed={reduceMotion} data-testid="toggle-motion" onClick={toggleMotion}>{reduceMotion ? 'ON' : 'OFF'}</button></div>
    <div className="help-step"><div style={{ flex: 1 }}><strong>Interface audio</strong><span>Audio cues are not used during the setup and lobby phase.</span></div><span className="role-state">INACTIVE</span></div>
    {desktop && <>
      <div className="help-step">
        <Signal size={16} color="#00cfe8" />
        <div style={{ flex: 1 }}>
          <strong>{network ? (network.lanEnabled ? 'Classroom network ON' : 'Local only') : 'Classroom network'}</strong>
          <span>{network ? (network.lanEnabled ? `Listening on ${network.bindAddress}. Guests need the access code.` : 'Only this computer can connect. Turn on classroom mode for other devices.') : 'Checking classroom network state.'}</span>
        </div>
        {network && <button type="button" className={`segment ${network.configured ? 'active' : ''}`} aria-pressed={network.configured} data-testid="toggle-classroom-network" disabled={networkBusy} onClick={() => void applyLanMode(!network.configured)}>{networkBusy ? 'SAVING' : network.configured ? 'ON' : 'OFF'}</button>}
      </div>
      {network && <ClassroomNetworkGraphic lanEnabled={network.lanEnabled} />}
      {network?.lanEnabled && <>
        <div className="field-label">Classroom addresses</div>
        {(network.lanAddresses ?? []).length > 0 ? (
          <div style={{ display: 'grid', gap: 10 }} data-testid="list-classroom-urls">
            {(network.lanAddresses ?? []).map((entry, index) => {
              if (!entry.url) return null;
              const fieldKey = `url-${entry.address}`;
              const urlTestId = index === 0 ? 'text-classroom-url' : `text-classroom-url-${index}`;
              const copyTestId = index === 0 ? 'button-copy-classroom-url' : `button-copy-classroom-url-${index}`;
              return <div key={entry.address} style={{ display: 'grid', gap: 4 }}>
                <div className="room-meta">{entry.interfaceName || 'Local network'}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <code style={{ flex: 1, padding: '10px 12px', background: '#0d171d', border: '1px solid #1d303a', borderRadius: 6, overflowWrap: 'anywhere', color: '#d8f8ff' }} data-testid={urlTestId}>{entry.url}</code>
                  <button type="button" className="secondary-button" data-testid={copyTestId} onClick={() => void copyValue(fieldKey, entry.url ?? '')}><Copy size={14} />{copiedField === fieldKey ? 'Copied' : 'Copy'}</button>
                </div>
              </div>;
            })}
          </div>
        ) : (
          <div className="status-banner" data-testid="text-classroom-no-address"><Info size={14} />No usable local network address found. Connect this computer to the classroom network, then reopen settings.</div>
        )}
      </>}
      {network?.lanEnabled && network.accessCode && <>
        <div className="field-label">Classroom access code</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <code style={{ flex: 1, padding: '10px 12px', background: '#0d171d', border: '1px solid #1d303a', borderRadius: 6, color: '#d8f8ff', letterSpacing: '.18em' }} data-testid="text-classroom-code">{network.accessCode}</code>
          <button type="button" className="secondary-button" data-testid="button-copy-classroom-code" onClick={() => void copyValue('code', network.accessCode ?? '')}><Copy size={14} />{copiedField === 'code' ? 'Copied' : 'Copy'}</button>
        </div>
        <div className="status-banner" style={{ marginTop: 12 }}><ShieldAlert size={14} />Use classroom mode only on a trusted local network. The access code changes each time the app starts.</div>
      </>}
      {network?.restartRequired && <>
        <div className="status-banner" style={{ marginTop: 12 }} data-testid="status-classroom-restart"><Info size={14} />Restart the app to apply the classroom network change.</div>
        <button type="button" className="secondary-button full-button" style={{ marginTop: 9 }} data-testid="button-restart-app" onClick={() => void restartApp()}>Restart app</button>
      </>}
      {networkError && <div className="form-error" data-testid="text-network-error">{networkError}</div>}
    </>}
    <div className="status-banner" style={{ marginTop: 12 }}><LockKeyhole size={14} />Preferences are stored on this device only.</div>
  </div>;
}

function LobbyPage() {
  const { roomCode: routeCode } = useParams<{ roomCode: string }>();
  const game = useGame();
  const [copied, setCopied] = useState(false);
  const [, setLocation] = useLocation();
  const [actionError, setActionError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [scenarioId, setScenarioId] = useState<ScenarioId>('gulf_coast_cascade');
  const copyTimer = useRef<number | undefined>(undefined);
  const room = game.room;
  const scenarios = game.config?.scenarios ?? [];
  const activeScenario = scenarios.find((s) => s.id === scenarioId);
  const self = room?.players.find((player) => player.id === game.playerId);
  const isHost = self?.isHost || room?.hostPlayerId === game.playerId;
  const connectedPlayers = room?.players.filter((player) => player.connected).length ?? 0;
  const minimum = game.config?.minimumPlayers ?? 2;
  const canStart = !!room && room.phase === 'lobby' && !!self?.connected && !!isHost && (room.mode === 'solo' ? connectedPlayers >= 1 : connectedPlayers >= minimum);
  const roles = game.config?.roles ?? [];
  const takenRoleIds = new Set(room?.players.filter((p) => p.id !== game.playerId && p.roleId).map((p) => p.roleId) ?? []);
  const currentRole = roles.find((role) => role.id === self?.roleId);
  const wrongRoom = room && room.roomCode !== routeCode;

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const runAction = async (
    event: 'select_role' | 'start_operation' | 'sim_command' | 'controller_inject' | 'leave_room',
    extra: Record<string, unknown> = {},
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!room) return { ok: false, error: 'No active channel.' };
    setActionError('');
    setBusyAction(event);
    try {
      await game.emitRoomAction(event, { roomCode: room.roomCode, playerId: game.playerId, ...extra });
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to complete request.';
      setActionError(message);
      return { ok: false, error: message };
    } finally {
      setBusyAction('');
    }
  };
  const copyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setActionError('Clipboard access is unavailable. Select the room code to copy it manually.');
    }
  };

  if (game.configLoading || (!room && (!game.connected || game.restoringSession))) return <main className="command-shell lobby-shell"><div className="gridwash" /><div className="shell-inner"><TopBar /><div className="loading-block" data-testid="status-lobby-loading"><div className="skeleton" />Re-establishing secure channel</div></div></main>;
  if (game.configError) return <main className="command-shell lobby-shell"><div className="shell-inner"><TopBar /><div className="status-banner error" data-testid="status-lobby-error"><ShieldAlert size={16} />Operation configuration failed to load.</div><button className="secondary-button" onClick={() => setLocation('/')} data-testid="button-return-home">Return to command</button></div></main>;
  if (!room || wrongRoom || !self) return <NoRoomPage />;
  if (room.phase === 'active') {
    if (!room.mission) return <main className="command-shell lobby-shell"><div className="gridwash" /><div className="shell-inner"><TopBar /><div className="status-banner error" data-testid="status-mission-unavailable"><ShieldAlert size={15} />Mission state is unavailable. Reconnect or return to command.</div><button className="secondary-button" style={{ marginTop: 18 }} data-testid="button-return-command" onClick={() => void runAction('leave_room')} disabled={!!busyAction}><ArrowLeft size={14} />Leave channel</button></div></main>;
    return <MissionScreen
      mission={room.mission}
      roomCode={room.roomCode}
      playerName={self.name}
      roleId={self.roleId}
      mode={room.mode}
      players={room.players}
      connected={game.connected && self.connected}
      actionPending={busyAction === 'sim_command' || busyAction === 'controller_inject'}
      actionError={actionError}
      onSimCommand={(workstation, targetId, operation, params) =>
        runAction('sim_command', { workstation, targetId, operation, params })
      }
      onControllerInject={(payload) => void runAction('controller_inject', payload)}
      onLeave={() => {
        if (game.connected && self.connected) void runAction('leave_room');
        else {
          game.clearSession();
          setLocation('/');
        }
      }}
    />;
  }
  
  return <main className="command-shell lobby-shell">
    <div className="gridwash" />
    <div className="shell-inner">
      <TopBar />
      <div className="lobby-main">
        <div className="lobby-top">
          <div><div className="eyebrow">Emergency coordination channel / {room.mode === 'solo' ? 'single operator' : 'multi-unit response'}</div><h1>Response <span>lobby</span></h1></div>
          <div className={`connection-pill ${game.connected ? '' : 'offline'}`} data-testid="status-connection">
            <Signal size={13} />{game.connected ? 'Command link stable' : 'Reconnecting to command'}
          </div>
        </div>
        {(game.error || actionError) && <div className="status-banner error lobby-error" data-testid="text-lobby-error"><ShieldAlert size={15} />{actionError || game.error}</div>}
        <div className="lobby-grid">
          <section className="panel">
            <div className="panel-head"><div className="panel-title"><Users size={15} />Assigned response unit</div><span className="capacity" data-testid="text-player-count">{connectedPlayers} ONLINE / {room.capacity} MAX</span></div>
            <div className="room-code-row">
              <div><div className="room-code" data-testid="text-room-code">{room.roomCode}</div><div className="room-meta">{room.mode === 'solo' ? 'Solo command channel' : 'Share this code with your response crew'}</div></div>
              <button className="secondary-button" data-testid="button-copy-code" onClick={() => void copyCode()}><Copy size={14} />{copied ? 'Copied' : 'Copy code'}{copied && <Check size={13} />}</button>
            </div>
            <div className="panel-body">
              {room.players.map((player) => {
                const role = roles.find((r) => r.id === player.roleId);
                const isSelf = player.id === game.playerId;
                return <div key={player.id} className="player-row" data-testid={`row-player-${player.id}`}>
                  <div className="player-avatar">{player.name.trim().slice(0, 2).toUpperCase() || 'OP'}</div>
                  <div className="player-info">
                    <div className="player-name">{player.name}{(player.isHost || player.id === room.hostPlayerId) && <span className="host-tag">Unit lead</span>}{isSelf && <span className="host-tag">You</span>}</div>
                    <div className="player-role" data-testid={`text-player-role-${player.id}`}>{role ? role.name : 'Role unassigned'}</div>
                  </div>
                  <span className={`player-status ${player.connected ? '' : 'disconnected'}`} data-testid={`status-player-${player.id}`}>{player.connected ? 'Connected' : 'Reconnecting'}</span>
                </div>;
              })}
              {Array.from({ length: Math.max(0, room.capacity - room.players.length) }, (_, index) => <div className="open-slot" key={`slot-${index}`} data-testid={`slot-open-${index + 1}`}><span className="slot-marker"><Users size={13} /></span><span>Open operator position</span></div>)}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><div className="panel-title"><Zap size={15} />Select your specialty</div><span className="capacity">{currentRole ? 'ASSIGNED' : 'REQUIRED'}</span></div>
            <div className="panel-body">
              {game.configLoading ? <div className="loading-block"><div className="skeleton" />Loading role data</div> : roles.length ? <div className="role-list">
                {roles.map((role: OperationRole) => {
                  const selected = self.roleId === role.id;
                  const taken = takenRoleIds.has(role.id);
                  return <button className={`role-option ${selected ? 'selected' : ''} ${taken ? 'taken' : ''}`} key={role.id} data-testid={`button-select-role-${role.id}`} disabled={!game.connected || !self.connected || taken || busyAction === 'select_role'} onClick={() => void runAction('select_role', { roleId: role.id })}>
                    <div className="role-name">{role.name}<span className="role-state">{selected ? 'SELECTED' : taken ? 'ASSIGNED' : 'AVAILABLE'}</span></div>
                    <div className="role-specialty">{role.specialty}</div><div className="role-capability">{role.capability}</div>
                  </button>;
                })}
              </div> : <div className="empty-role" data-testid="status-no-roles">No response specialties are available.</div>}
              <div className="readiness">
                <div className="readiness-line"><span>Unit readiness</span><span className={`ready-state ${canStart ? 'good' : ''}`} data-testid="status-readiness">{canStart ? 'Ready to deploy' : room.mode === 'multiplayer' && connectedPlayers < minimum ? `Awaiting ${minimum - connectedPlayers} responder${minimum === connectedPlayers + 1 ? '' : 's'}` : 'Awaiting unit lead'}</span></div>
                <div className="readiness-bar" aria-label={`${connectedPlayers} of ${room.capacity} positions connected`}>{Array.from({ length: room.capacity }, (_, i) => <i key={i} className={i < connectedPlayers ? 'filled' : ''} />)}</div>
              </div>
              <div className="lobby-actions">
                <button className="danger-button" data-testid="button-leave-room" onClick={() => void runAction('leave_room')} disabled={!!busyAction}><ArrowLeft size={14} />Leave channel</button>
                {isHost &&                 <button className="primary-button" data-testid="button-start-operation" onClick={() => void runAction('start_operation', { scenarioId })} disabled={!canStart || !!busyAction || !game.connected}><ShieldCheck size={15} />{busyAction === 'start_operation' ? 'Requesting start…' : 'Begin operation'}<ChevronRight size={15} /></button>}
              </div>
            </div>
          </section>
          <section className="panel" style={{ gridColumn: '1 / -1' }}>
            <div className="panel-head"><div className="panel-title"><ShieldAlert size={15} />Exercise scenario</div><span className="capacity">{isHost ? 'UNIT LEAD SELECTS' : 'UNIT LEAD CONTROLS'}</span></div>
            <div className="panel-body">
              <div className="role-list">
                {scenarios.map((scenario: ScenarioDefinition) => {
                  const selected = scenario.id === scenarioId;
                  return <button
                    key={scenario.id}
                    type="button"
                    className={`role-option scenario-option ${selected ? 'selected' : ''}`}
                    data-testid={`button-select-scenario-${scenario.id}`}
                    disabled={!isHost || !!busyAction}
                    onClick={() => setScenarioId(scenario.id)}
                  >
                    <div className="scenario-thumb"><ScenarioImage id={scenario.id} /></div>
                    <div className="scenario-copy">
                      <div className="role-name">{scenario.name}<span className="role-state">{selected ? 'SELECTED' : scenario.level.toUpperCase()}</span></div>
                      <div className="role-specialty">{scenario.durationMinutes}-minute response window</div>
                      <div className="role-capability">{scenario.summary}</div>
                    </div>
                  </button>;
                })}
              </div>
              {activeScenario && <div className="room-meta">Selected: {activeScenario.name} · {activeScenario.level}</div>}
            </div>
          </section>
        </div>
        <footer className="lobby-footer"><span>Awaiting host authorization to begin</span><span>Channel {room.roomCode} / {room.mode.toUpperCase()}</span></footer>
      </div>
    </div>
  </main>;
}

function NoRoomPage() {
  const [, setLocation] = useLocation();
  const game = useGame();
  return <main className="command-shell lobby-shell"><div className="gridwash" /><div className="shell-inner"><TopBar />
    <div className="loading-block" style={{ paddingTop: 100 }}><ShieldAlert size={24} color="#df525b" style={{ margin: '0 auto 18px' }} />
      <div data-testid="status-room-missing">{game.connected ? 'This response channel is unavailable.' : 'Waiting for command link to reconnect…'}</div>
      {game.connected && <button className="secondary-button" style={{ marginTop: 22 }} data-testid="button-return-menu" onClick={() => { game.clearSession(); setLocation('/'); }}><ArrowLeft size={14} />Return to command</button>}
      {!game.connected && <button className="secondary-button" style={{ marginTop: 22 }} data-testid="button-return-menu" onClick={() => { game.clearSession(); setLocation('/'); }}>Return to command</button>}
    </div></div></main>;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function Router() {
  return <RoutedErrorBoundary><Switch>
    <Route path="/" component={MainMenu} />
    <Route path="/lobby/:roomCode" component={LobbyPage} />
    <Route component={NotFound} />
  </Switch></RoutedErrorBoundary>;
}

function App() {
  return <QueryClientProvider client={queryClient}>
    <TooltipProvider><GameProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter></GameProvider><Toaster /></TooltipProvider>
  </QueryClientProvider>;
}

export default App;
