import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { logger } from "./logger";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const RECONNECT_WINDOW_MS = 60_000;
const EMPTY_ROOM_WINDOW_MS = 180_000;
const ROLE_IDS = ["hacker", "engineer", "strategist", "technician"] as const;

type RoleId = (typeof ROLE_IDS)[number];
type RoomMode = "multiplayer" | "solo";
type RoomPhase = "lobby" | "active";
type MissionPhase = "active" | "complete";
type MissionCellKind = "source" | "line" | "endpoint" | "empty";

interface MissionCell {
  index: number;
  kind: MissionCellKind;
  rotation: number;
  powered: boolean;
  label?: string;
  targetId?: string;
}

interface MissionTarget {
  id: string;
  label: string;
  cellIndex: number;
  energized: boolean;
}

interface MissionSnapshot {
  phase: MissionPhase;
  title: string;
  briefing: string;
  gridSize: number;
  moves: number;
  cells: MissionCell[];
  targets: MissionTarget[];
}

interface PublicPlayer {
  id: string;
  name: string;
  roleId: RoleId;
  connected: boolean;
  isHost: boolean;
}

interface RoomSnapshot {
  roomCode: string;
  capacity: number;
  mode: RoomMode;
  phase: RoomPhase;
  hostPlayerId: string;
  players: PublicPlayer[];
  mission: MissionSnapshot | null;
}

interface PlayerRecord extends PublicPlayer {
  reconnectDigest: string;
  socketId: string | null;
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

interface OperationRoom {
  roomCode: string;
  capacity: number;
  mode: RoomMode;
  phase: RoomPhase;
  hostPlayerId: string;
  players: Map<string, PlayerRecord>;
  mission: MissionSnapshot | null;
  emptyRoomTimer?: ReturnType<typeof setTimeout>;
}

interface SessionResult {
  ok: true;
  room: RoomSnapshot;
  playerId: string;
  reconnectToken: string;
}

interface RoomResult {
  ok: true;
  room: RoomSnapshot;
}

interface FailureResult {
  ok: false;
  error: string;
}

type SessionAck = (result: SessionResult | FailureResult) => void;
type RoomAck = (result: RoomResult | FailureResult) => void;
type Payload = Record<string, unknown>;

interface SocketSession {
  roomCode: string;
  playerId: string;
}

const rooms = new Map<string, OperationRoom>();
const sessions = new Map<string, SocketSession>();

function asPayload(value: unknown): Payload | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Payload;
}

function playerName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  const length = Array.from(name).length;
  if (length < 2 || length > 24 || /[\u0000-\u001f\u007f]/.test(name)) {
    return null;
  }
  return name;
}

function roomCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return ROOM_CODE_PATTERN.test(normalized) ? normalized : null;
}

function roleId(value: unknown): RoleId | null {
  return typeof value === "string" && ROLE_IDS.includes(value as RoleId)
    ? (value as RoleId)
    : null;
}

function digestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function tokenMatches(token: unknown, digest: string): boolean {
  if (typeof token !== "string" || token.length < 32 || token.length > 128) {
    return false;
  }
  const candidate = Buffer.from(digestToken(token), "hex");
  const expected = Buffer.from(digest, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function snapshot(room: OperationRoom): RoomSnapshot {
  return {
    roomCode: room.roomCode,
    capacity: room.capacity,
    mode: room.mode,
    phase: room.phase,
    hostPlayerId: room.hostPlayerId,
    players: Array.from(room.players.values(), (player) => ({
      id: player.id,
      name: player.name,
      roleId: player.roleId,
      connected: player.connected,
      isHost: player.id === room.hostPlayerId,
    })),
    mission: room.mission
      ? {
          ...room.mission,
          cells: room.mission.cells.map((cell) => ({ ...cell })),
          targets: room.mission.targets.map((target) => ({ ...target })),
        }
      : null,
  };
}

function emitRoom(io: Server, room: OperationRoom): void {
  io.to(room.roomCode).emit("room_update", snapshot(room));
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let code = "";
    for (let index = 0; index < 6; index += 1) {
      code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  throw new Error("Could not allocate a unique operation room code");
}

function createPlayer(name: string, role: RoleId, socketId: string) {
  const reconnectToken = randomBytes(32).toString("base64url");
  const player: PlayerRecord = {
    id: randomUUID(),
    name,
    roleId: role,
    connected: true,
    isHost: false,
    reconnectDigest: digestToken(reconnectToken),
    socketId,
  };
  return { player, reconnectToken };
}

function findOpenRole(room: OperationRoom): RoleId | null {
  const occupied = new Set(Array.from(room.players.values(), (player) => player.roleId));
  return ROLE_IDS.find((role) => !occupied.has(role)) ?? null;
}

function missionCellConnections(cell: MissionCell): number[] {
  if (cell.kind === "source") return [0, 1, 2, 3];
  if (cell.kind === "line") return cell.rotation % 2 === 0 ? [0, 2] : [1, 3];
  if (cell.kind === "endpoint") return [cell.rotation % 4];
  return [];
}

function refreshMission(mission: MissionSnapshot): MissionSnapshot {
  const cellsByIndex = new Map(mission.cells.map((cell) => [cell.index, cell]));
  const source = mission.cells.find((cell) => cell.kind === "source");
  const powered = new Set<number>();
  if (source) {
    const queue = [source.index];
    powered.add(source.index);
    while (queue.length > 0) {
      const index = queue.shift();
      if (index === undefined) continue;
      const cell = cellsByIndex.get(index);
      if (!cell) continue;
      const connections = new Set(missionCellConnections(cell));
      const row = Math.floor(index / mission.gridSize);
      const column = index % mission.gridSize;
      const neighbors = [
        { direction: 0, row: row - 1, column },
        { direction: 1, row, column: column + 1 },
        { direction: 2, row: row + 1, column },
        { direction: 3, row, column: column - 1 },
      ];
      for (const neighbor of neighbors) {
        if (!connections.has(neighbor.direction)) continue;
        if (
          neighbor.row < 0 ||
          neighbor.row >= mission.gridSize ||
          neighbor.column < 0 ||
          neighbor.column >= mission.gridSize
        ) {
          continue;
        }
        const neighborIndex = neighbor.row * mission.gridSize + neighbor.column;
        const adjacent = cellsByIndex.get(neighborIndex);
        const oppositeDirection = (neighbor.direction + 2) % 4;
        if (
          adjacent &&
          missionCellConnections(adjacent).includes(oppositeDirection) &&
          !powered.has(neighborIndex)
        ) {
          powered.add(neighborIndex);
          queue.push(neighborIndex);
        }
      }
    }
  }

  const cells = mission.cells.map((cell) => ({
    ...cell,
    powered: powered.has(cell.index),
  }));
  const targets = mission.targets.map((target) => ({
    ...target,
    energized: powered.has(target.cellIndex),
  }));
  const complete = targets.length > 0 && targets.every((target) => target.energized);
  return {
    ...mission,
    phase: complete ? "complete" : "active",
    cells,
    targets,
  };
}

function createMission(): MissionSnapshot {
  const gridSize = 5;
  const cells: MissionCell[] = Array.from({ length: gridSize * gridSize }, (_, index) => ({
    index,
    kind: "empty",
    rotation: 0,
    powered: false,
  }));
  const setCell = (
    index: number,
    kind: MissionCellKind,
    rotation: number,
    label?: string,
    targetId?: string,
  ) => {
    cells[index] = {
      index,
      kind,
      rotation,
      powered: false,
      ...(label ? { label } : {}),
      ...(targetId ? { targetId } : {}),
    };
  };

  setCell(12, "source", 0, "Microgrid control");
  setCell(2, "endpoint", 0, "North hospital", "hospital");
  setCell(7, "line", 1);
  setCell(10, "endpoint", 0, "West shelter", "shelter");
  setCell(11, "line", 0);
  setCell(14, "endpoint", 0, "East waterworks", "waterworks");
  setCell(13, "line", 0);
  setCell(22, "endpoint", 1, "South relay", "relay");
  setCell(17, "line", 1);

  return refreshMission({
    phase: "active",
    title: "North grid restoration",
    briefing:
      "Rotate the conduit segments to reconnect the microgrid to four critical city systems.",
    gridSize,
    moves: 0,
    cells,
    targets: [
      { id: "hospital", label: "North hospital", cellIndex: 2, energized: false },
      { id: "shelter", label: "West shelter", cellIndex: 10, energized: false },
      { id: "waterworks", label: "East waterworks", cellIndex: 14, energized: false },
      { id: "relay", label: "South relay", cellIndex: 22, energized: false },
    ],
  });
}

function rotateMissionCell(
  mission: MissionSnapshot,
  cellIndex: number,
): MissionSnapshot | null {
  const cell = mission.cells[cellIndex];
  if (
    mission.phase === "complete" ||
    !cell ||
    (cell.kind !== "line" && cell.kind !== "endpoint")
  ) {
    return null;
  }
  const cells = mission.cells.map((candidate) =>
    candidate.index === cellIndex
      ? { ...candidate, rotation: (candidate.rotation + 1) % 4 }
      : candidate,
  );
  return refreshMission({ ...mission, cells, moves: mission.moves + 1 });
}

function nameIsTaken(room: OperationRoom, name: string): boolean {
  const normalized = name.toLocaleLowerCase();
  return Array.from(room.players.values()).some(
    (player) => player.name.toLocaleLowerCase() === normalized,
  );
}

function clearTimers(player: PlayerRecord): void {
  if (player.disconnectTimer) {
    clearTimeout(player.disconnectTimer);
    delete player.disconnectTimer;
  }
}

function clearEmptyRoomTimer(room: OperationRoom): void {
  if (room.emptyRoomTimer) {
    clearTimeout(room.emptyRoomTimer);
    delete room.emptyRoomTimer;
  }
}

function bindPlayer(
  io: Server,
  socket: Socket,
  room: OperationRoom,
  player: PlayerRecord,
): void {
  const previousSession = sessions.get(socket.id);
  if (previousSession) {
    const previousRoom = rooms.get(previousSession.roomCode);
    const previousPlayer = previousRoom?.players.get(previousSession.playerId);
    if (previousRoom && previousPlayer) {
      removePlayer(io, previousRoom, previousPlayer.id, socket.id);
    }
    void socket.leave(previousSession.roomCode);
  }

  const previousSocketId = player.socketId;
  if (previousSocketId && previousSocketId !== socket.id) {
    sessions.delete(previousSocketId);
    io.sockets.sockets.get(previousSocketId)?.disconnect(true);
  }

  clearTimers(player);
  clearEmptyRoomTimer(room);
  player.socketId = socket.id;
  player.connected = true;
  sessions.set(socket.id, { roomCode: room.roomCode, playerId: player.id });
  void socket.join(room.roomCode);
}

function removePlayer(
  io: Server,
  room: OperationRoom,
  playerId: string,
  socketId?: string,
): void {
  const player = room.players.get(playerId);
  if (!player || (socketId && player.socketId !== socketId)) return;

  clearTimers(player);
  if (player.socketId) {
    sessions.delete(player.socketId);
    if (!socketId || player.socketId !== socketId) {
      io.sockets.sockets.get(player.socketId)?.leave(room.roomCode);
    }
  }

  room.players.delete(playerId);
  if (room.hostPlayerId === playerId) {
    const nextHost =
      Array.from(room.players.values()).find((candidate) => candidate.connected) ??
      room.players.values().next().value;
    if (nextHost) room.hostPlayerId = nextHost.id;
  }

  if (room.players.size === 0) {
    clearEmptyRoomTimer(room);
    rooms.delete(room.roomCode);
    return;
  }
  emitRoom(io, room);
}

function scheduleRoomCleanup(room: OperationRoom): void {
  const anyConnected = Array.from(room.players.values()).some((player) => player.connected);
  if (anyConnected || room.players.size === 0) return;
  clearEmptyRoomTimer(room);
  room.emptyRoomTimer = setTimeout(() => {
    const current = rooms.get(room.roomCode);
    if (current === room) {
      rooms.delete(room.roomCode);
      logger.info({ roomCode: room.roomCode }, "Removed inactive operation room");
    }
  }, EMPTY_ROOM_WINDOW_MS);
  room.emptyRoomTimer.unref?.();
}

function fail(
  acknowledge: SessionAck | RoomAck | undefined,
  message: string,
): void {
  if (!acknowledge) return;
  (acknowledge as (result: FailureResult) => void)({
    ok: false,
    error: message,
  });
}

function sessionSuccess(
  room: OperationRoom,
  player: PlayerRecord,
  reconnectToken: string,
): SessionResult {
  return {
    ok: true,
    room: snapshot(room),
    playerId: player.id,
    reconnectToken,
  };
}

export function attachOperationSockets(httpServer: HttpServer): void {
  const io = new Server(httpServer, { path: "/socket.io" });

  io.on("connection", (socket) => {
    socket.on("create_room", (rawPayload: unknown, acknowledge?: SessionAck) => {
      const payload = asPayload(rawPayload);
      const name = playerName(payload?.playerName);
      const capacity = payload?.maxPlayers;
      if (!payload || !name) {
        fail(acknowledge, "Enter a player name between 2 and 24 characters.");
        return;
      }
      if (capacity !== 2 && capacity !== 3 && capacity !== 4) {
        fail(acknowledge, "Choose a room size from 2 to 4 players.");
        return;
      }

      const code = generateRoomCode();
      const room: OperationRoom = {
        roomCode: code,
        capacity,
        mode: "multiplayer",
        phase: "lobby",
        hostPlayerId: "",
        players: new Map(),
        mission: null,
      };
      const { player, reconnectToken } = createPlayer(name, ROLE_IDS[0], socket.id);
      room.hostPlayerId = player.id;
      room.players.set(player.id, player);
      rooms.set(code, room);
      bindPlayer(io, socket, room, player);
      acknowledge?.(sessionSuccess(room, player, reconnectToken));
      emitRoom(io, room);
    });

    socket.on("join_room", (rawPayload: unknown, acknowledge?: SessionAck) => {
      const payload = asPayload(rawPayload);
      const code = roomCode(payload?.roomCode);
      const name = playerName(payload?.playerName);
      if (!payload || !code || !name) {
        fail(acknowledge, "Enter a valid six-character room code and player name.");
        return;
      }

      const room = rooms.get(code);
      if (!room) {
        fail(acknowledge, "Operation not found. Check the code and try again.");
        return;
      }
      if (room.phase !== "lobby") {
        fail(acknowledge, "This operation has already started.");
        return;
      }

      const requestedPlayerId = payload.playerId;
      if (requestedPlayerId !== undefined || payload.reconnectToken !== undefined) {
        if (typeof requestedPlayerId !== "string" || typeof payload.reconnectToken !== "string") {
          fail(acknowledge, "Reconnect details are incomplete. Rejoin with your name instead.");
          return;
        }
        const existingPlayer = room.players.get(requestedPlayerId);
        if (!existingPlayer || !tokenMatches(payload.reconnectToken, existingPlayer.reconnectDigest)) {
          fail(acknowledge, "Reconnect details are invalid or expired.");
          return;
        }
        bindPlayer(io, socket, room, existingPlayer);
        acknowledge?.(sessionSuccess(room, existingPlayer, payload.reconnectToken));
        emitRoom(io, room);
        return;
      }

      if (room.players.size >= room.capacity) {
        fail(acknowledge, "This operation is full.");
        return;
      }
      if (nameIsTaken(room, name)) {
        fail(acknowledge, "That player name is already in this operation.");
        return;
      }
      const role = findOpenRole(room);
      if (!role) {
        fail(acknowledge, "All response roles are already assigned.");
        return;
      }

      const { player, reconnectToken } = createPlayer(name, role, socket.id);
      room.players.set(player.id, player);
      bindPlayer(io, socket, room, player);
      acknowledge?.(sessionSuccess(room, player, reconnectToken));
      emitRoom(io, room);
    });

    socket.on("join_solo", (rawPayload: unknown, acknowledge?: SessionAck) => {
      const payload = asPayload(rawPayload);
      const name = playerName(payload?.playerName);
      if (!payload || !name) {
        fail(acknowledge, "Enter a player name between 2 and 24 characters.");
        return;
      }

      const code = generateRoomCode();
      const room: OperationRoom = {
        roomCode: code,
        capacity: 1,
        mode: "solo",
        phase: "lobby",
        hostPlayerId: "",
        players: new Map(),
        mission: null,
      };
      const { player, reconnectToken } = createPlayer(name, ROLE_IDS[0], socket.id);
      room.hostPlayerId = player.id;
      room.players.set(player.id, player);
      rooms.set(code, room);
      bindPlayer(io, socket, room, player);
      acknowledge?.(sessionSuccess(room, player, reconnectToken));
      emitRoom(io, room);
    });

    socket.on("reconnect_player", (rawPayload: unknown, acknowledge?: SessionAck) => {
      const payload = asPayload(rawPayload);
      const code = roomCode(payload?.roomCode);
      const id = payload?.playerId;
      if (!code || typeof id !== "string" || typeof payload?.reconnectToken !== "string") {
        fail(acknowledge, "Reconnect details are invalid.");
        return;
      }

      const room = rooms.get(code);
      const player = room?.players.get(id);
      if (!room || !player || !tokenMatches(payload.reconnectToken, player.reconnectDigest)) {
        fail(acknowledge, "Your operation session expired. Create or join an operation again.");
        return;
      }

      bindPlayer(io, socket, room, player);
      acknowledge?.(sessionSuccess(room, player, payload.reconnectToken));
      emitRoom(io, room);
    });

    socket.on("select_role", (rawPayload: unknown, acknowledge?: RoomAck) => {
      const payload = asPayload(rawPayload);
      const code = roomCode(payload?.roomCode);
      const id = payload?.playerId;
      const role = roleId(payload?.roleId);
      const room = code ? rooms.get(code) : undefined;
      const player = room && typeof id === "string" ? room.players.get(id) : undefined;
      if (!room || !player || player.socketId !== socket.id) {
        fail(acknowledge, "Your player session is not connected to this operation.");
        return;
      }
      if (!role) {
        fail(acknowledge, "Choose one of the available response roles.");
        return;
      }
      if (room.phase !== "lobby") {
        fail(acknowledge, "Roles cannot change after the operation starts.");
        return;
      }
      const roleInUse = Array.from(room.players.values()).some(
        (other) => other.id !== player.id && other.roleId === role,
      );
      if (roleInUse) {
        fail(acknowledge, "That role has already been assigned.");
        return;
      }

      player.roleId = role;
      acknowledge?.({ ok: true, room: snapshot(room) });
      emitRoom(io, room);
    });

    socket.on("start_operation", (rawPayload: unknown, acknowledge?: RoomAck) => {
      const payload = asPayload(rawPayload);
      const code = roomCode(payload?.roomCode);
      const id = payload?.playerId;
      const room = code ? rooms.get(code) : undefined;
      const player = room && typeof id === "string" ? room.players.get(id) : undefined;
      if (!room || !player || player.socketId !== socket.id) {
        fail(acknowledge, "Your player session is not connected to this operation.");
        return;
      }
      if (player.id !== room.hostPlayerId) {
        fail(acknowledge, "Only the operation host can start.");
        return;
      }
      if (room.phase !== "lobby") {
        fail(acknowledge, "This operation has already started.");
        return;
      }
      const connectedPlayers = Array.from(room.players.values()).filter(
        (candidate) => candidate.connected,
      ).length;
      if (room.mode === "multiplayer" && connectedPlayers < 2) {
        fail(acknowledge, "At least two connected responders are required.");
        return;
      }
      if (room.mode === "solo" && connectedPlayers !== 1) {
        fail(acknowledge, "Solo operations require only the host to be connected.");
        return;
      }

      room.phase = "active";
      room.mission = createMission();
      acknowledge?.({ ok: true, room: snapshot(room) });
      emitRoom(io, room);
    });

    socket.on("rotate_tile", (rawPayload: unknown, acknowledge?: RoomAck) => {
      const payload = asPayload(rawPayload);
      const code = roomCode(payload?.roomCode);
      const id = payload?.playerId;
      const cellIndex = payload?.cellIndex;
      const room = code ? rooms.get(code) : undefined;
      const player = room && typeof id === "string" ? room.players.get(id) : undefined;
      if (!room || !player || player.socketId !== socket.id || !player.connected) {
        fail(acknowledge, "Your player session is not connected to this operation.");
        return;
      }
      if (room.phase !== "active" || !room.mission) {
        fail(acknowledge, "The grid-restoration operation is not active.");
        return;
      }
      if (
        typeof cellIndex !== "number" ||
        !Number.isInteger(cellIndex) ||
        cellIndex < 0 ||
        cellIndex >= room.mission.cells.length
      ) {
        fail(acknowledge, "Choose a valid conduit on the grid.");
        return;
      }
      const updatedMission = rotateMissionCell(room.mission, cellIndex);
      if (!updatedMission) {
        fail(acknowledge, "That grid cell cannot be rotated.");
        return;
      }

      room.mission = updatedMission;
      acknowledge?.({ ok: true, room: snapshot(room) });
      emitRoom(io, room);
    });

    socket.on("leave_room", (rawPayload: unknown, acknowledge?: RoomAck) => {
      const payload = asPayload(rawPayload);
      const code = roomCode(payload?.roomCode);
      const id = payload?.playerId;
      const room = code ? rooms.get(code) : undefined;
      const player = room && typeof id === "string" ? room.players.get(id) : undefined;
      if (!room || !player || player.socketId !== socket.id) {
        fail(acknowledge, "Your player session is not connected to this operation.");
        return;
      }

      sessions.delete(socket.id);
      void socket.leave(room.roomCode);
      removePlayer(io, room, player.id, socket.id);
      acknowledge?.({ ok: true, room: snapshot(room) });
    });

    socket.on("disconnect", () => {
      const session = sessions.get(socket.id);
      sessions.delete(socket.id);
      if (!session) return;
      const room = rooms.get(session.roomCode);
      const player = room?.players.get(session.playerId);
      if (!room || !player || player.socketId !== socket.id) return;

      player.connected = false;
      player.socketId = null;
      player.disconnectTimer = setTimeout(() => {
        const currentRoom = rooms.get(session.roomCode);
        const currentPlayer = currentRoom?.players.get(session.playerId);
        if (currentRoom && currentPlayer && !currentPlayer.connected) {
          removePlayer(io, currentRoom, currentPlayer.id);
        }
      }, RECONNECT_WINDOW_MS);
      player.disconnectTimer.unref?.();
      scheduleRoomCleanup(room);
      emitRoom(io, room);
    });
  });
