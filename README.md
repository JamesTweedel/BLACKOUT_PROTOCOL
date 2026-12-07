# BLACKOUT-PROTOCOL                                                                                                                                                      :::writing{variant="document" id="73182"}
# BLACKOUT PROTOCOL — Initial Game Development

Build a professional, browser-based multiplayer cooperative survival strategy game called BLACKOUT PROTOCOL.

## CORE CONCEPT

Players are members of an emergency response team attempting to restore electricity to a futuristic city following a catastrophic infrastructure failure.

The game supports:
- Online multiplayer for 2–4 players.
- Private game rooms with automatically generated room codes.
- Solo gameplay.
- Four unique player roles.
- Real-time multiplayer synchronization.

## TECHNOLOGY

Use:
- React
- TypeScript
- Vite
- Node.js
- Express
- Socket.IO for real-time multiplayer communication.
- CSS for custom styling and animations.

Use a server-authoritative game state. Players must never independently control or overwrite the shared game state.

## VISUAL DESIGN

Create a premium science-fiction aesthetic.

Design inspiration:
- Futuristic emergency command centers.
- Cyberpunk city infrastructure.
- Dark charcoal and black backgrounds.
- Electric blue and cyan interface accents.
- Red emergency alerts.
- Glowing interactive power-grid elements.
- Animated interface transitions.

Avoid generic gaming templates. Make the interface look like a professionally designed commercial video game.

## INITIAL SCREENS

1. Main Menu
   - BLACKOUT PROTOCOL logo.
   - New Operation.
   - Join Operation.
   - Solo Operation.
   - How to Play.
   - Settings.

2. Create Operation
   - Generate a unique six-character room code.
   - Allow 2–4 player capacity.
   - Display the room code prominently.
   - Allow the host to start the operation.

3. Join Operation
   - Enter room code.
   - Enter player name.
   - Join an existing room.
   - Display helpful error messages.

4. Multiplayer Lobby
   - Display all connected players.
   - Display assigned player roles.
   - Show available and occupied positions.
   - Allow the host to start when at least two players are connected.

## FOUR PLAYER ROLES

HACKER:
Can inspect network infrastructure and identify compromised systems.

ENGINEER:
Can inspect the electrical grid and reroute power.

STRATEGIST:
Can inspect city priorities, emergency objectives, and available resources.

TECHNICIAN:
Can inspect damaged substations and perform repairs.

Each role must have different information and capabilities.
