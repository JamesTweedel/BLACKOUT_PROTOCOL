export type MissionCellKind = "source" | "line" | "endpoint" | "empty";

export type MissionSnapshot = {
  phase: "active" | "complete";
  title: string;
  briefing: string;
  gridSize: number;
  moves: number;
  cells: Array<{
    index: number;
    kind: MissionCellKind;
    rotation: number;
    powered: boolean;
    label?: string;
    targetId?: string;
  }>;
  targets: Array<{
    id: string;
    label: string;
    cellIndex: number;
    energized: boolean;
  }>;
};
