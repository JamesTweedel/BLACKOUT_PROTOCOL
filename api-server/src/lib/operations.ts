// Authoritative operations module.
//
// The simulation engine and Socket.IO handlers live at the repository root
// (simulation-engine.ts + operations.ts). The browser/API server and the
// Electron desktop shell both load that same code, so there is only one set
// of mission rules. The old grid-based implementation that used to live here
// has been removed.
export {
  getOperationConfig,
  getOperationStatus,
  registerOperationHandlers,
} from "../../../operations";
