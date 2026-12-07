# BLACKOUT PROTOCOL — Initial Game Development

A professional, browser-based multiplayer cooperative survival strategy game.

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

## FOUR PLAYER ROLES

HACKER:
Can inspect network infrastructure and identify compromised systems.

ENGINEER:
Can inspect the electrical grid and reroute power.

STRATEGIST:
Can inspect city priorities, emergency objectives, and available resources.

TECHNICIAN:
Can inspect damaged substations and perform repairs.
