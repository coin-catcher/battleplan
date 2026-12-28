import type { MindmapLinkKind } from './link-relocation';
import type { ProjectTask, TaskStatus } from './models';
import type { TaskGraphEdge } from './task-graph';
import {
  depthByNormalLinks,
  normalChildIds,
  rootTaskIds,
  siblingDependencyIds,
} from './dependencies';
import { mindmapNodeSize, mindmapShapeForTask } from './mindmap-shape';
import { mindmapCanvasCenter, mindmapCanvasWorldSpan } from './project-ui-state';

export type MindmapShape =
  | 'project'
  | 'code'
  | 'research'
  | 'subproject'
  | 'decision'
  | 'gate'
  | 'fog'
  | 'brainstorm'
  | 'architect';

export interface MindmapNode {
  id: string;
  kind: 'project' | 'task';
  shape: MindmapShape;
  label: string;
  status?: TaskStatus;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type MindmapLineStroke = 'solid' | 'dashed' | 'dotted';

export interface MindmapEdge {
  kind: MindmapLinkKind;
  from: string;
  to: string;
  stroke: MindmapLineStroke;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MindmapLayout {
  width: number;
  height: number;
  nodes: MindmapNode[];
  edges: MindmapEdge[];
}

export const PROJECT_RADIUS = 68;
export const TASK_WIDTH = 156;
export const TASK_HEIGHT = 64;
/** Bumped when persisted map coordinates are stored in framed world space (no per-layout reframe). */
export const MINDMAP_PLACEMENT_VERSION = 4;

export interface LayoutMindmapOptions {
  /**
   * When true, `map_x` / `map_y` are already in framed world coordinates.
   * Skips {@link applyMindmapCanvasFrame} so drag and reload do not re-center the graph.
   */
  useFramedCoordinates?: boolean;
}

/** True once migration has stored coordinates in framed world space. */
export function mindmapUsesFramedCoordinates(mindmapPlacementVersion: number | undefined): boolean {
  return (mindmapPlacementVersion ?? 0) >= MINDMAP_PLACEMENT_VERSION;
}

export function layoutMindmapOptionsForProject(
  project: Pick<import('./models').Project, 'mindmap_placement_version' | 'map_x' | 'map_y'> | null | undefined,
  tasks: Pick<ProjectTask, 'map_x' | 'map_y'>[] = [],
): LayoutMindmapOptions {
  const version = project?.mindmap_placement_version ?? 0;
  if (project && mindmapUsesFramedCoordinates(version)) {
    return { useFramedCoordinates: true };
  }
  if (project && mindmapPinsUseLegacyPreFrameSpace(project, tasks) && !hasAnyFramedWorldTaskPin(tasks)) {
    return { useFramedCoordinates: false };
  }
  const taskPins = tasks
    .map((task) => resolvePersistedMindmapPin(task.map_x, task.map_y))
    .filter((pin): pin is { x: number; y: number } => pin !== undefined);
  const framedTaskPins = taskPins.filter((pin) => pin.x > LEGACY_MINDMAP_PIN_MAX + 400).length;
  const usesFramedTasks = framedTaskPins >= Math.max(1, Math.ceil(taskPins.length / 2));
  // v3+ stored world pins; v4+ skips canvas reframe on every layout pass.
  return {
    useFramedCoordinates: usesFramedTasks || version >= MINDMAP_PLACEMENT_VERSION,
  };
}
export const MINDMAP_CANVAS_MARGIN_PX = 80;

/** Legacy rows used (0,0) before placement migration — not a real user pin. */
export function isMindmapPinSentinel(mapX: number | undefined, mapY: number | undefined): boolean {
  return mapX === 0 && mapY === 0;
}

/** True when stored coordinates should drive layout (not auto-spiral). */
export function hasPersistedMindmapPin(mapX: number | undefined, mapY: number | undefined): boolean {
  return Number.isFinite(mapX) && Number.isFinite(mapY) && !isMindmapPinSentinel(mapX, mapY);
}

/** Coerce persisted / API map coords to finite numbers (reject NaN, strings, sentinel). */
export function normalizeMindmapCoordinate(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export function resolvePersistedMindmapPin(
  mapX: unknown,
  mapY: unknown,
): { x: number; y: number } | undefined {
  const x = normalizeMindmapCoordinate(mapX);
  const y = normalizeMindmapCoordinate(mapY);
  if (x === undefined || y === undefined) return undefined;
  if (isMindmapPinSentinel(x, y)) return undefined;
  return { x, y };
}

export function taskHasPersistedMindmapPin(task: Pick<ProjectTask, 'map_x' | 'map_y'>): boolean {
  return resolvePersistedMindmapPin(task.map_x, task.map_y) !== undefined;
}

export const LEGACY_MINDMAP_PIN_MAX = 2_500;

export function hasAnyFramedWorldTaskPin(tasks: Pick<ProjectTask, 'map_x' | 'map_y'>[]): boolean {
  return tasks.some((task) => {
    const pin = resolvePersistedMindmapPin(task.map_x, task.map_y);
    return pin !== undefined && pin.x > LEGACY_MINDMAP_PIN_MAX;
  });
}

/** Pre–world-canvas pins sit in the top-left quadrant; v4+ framed pins are near canvas center. */
export function mindmapPinsUseLegacyPreFrameSpace(
  project: Pick<import('./models').Project, 'map_x' | 'map_y'>,
  tasks: Pick<ProjectTask, 'map_x' | 'map_y'>[],
): boolean {
  const pins = [
    resolvePersistedMindmapPin(project.map_x, project.map_y),
    ...tasks.map((task) => resolvePersistedMindmapPin(task.map_x, task.map_y)),
  ].filter((pin): pin is { x: number; y: number } => pin !== undefined);
  if (pins.length === 0) return false;
  const clustered = pins.filter((pin) => pin.x <= LEGACY_MINDMAP_PIN_MAX && pin.y <= LEGACY_MINDMAP_PIN_MAX);
  return clustered.length >= Math.max(3, Math.ceil(pins.length * 0.6));
}

/** Project still in the legacy corner while tasks already use framed world coordinates. */
export function projectAndTasksMindmapSpaceMismatch(
  project: Pick<import('./models').Project, 'map_x' | 'map_y'>,
  tasks: Pick<ProjectTask, 'map_x' | 'map_y'>[],
): boolean {
  const projectPin = resolvePersistedMindmapPin(project.map_x, project.map_y);
  if (!projectPin || projectPin.x >= LEGACY_MINDMAP_PIN_MAX) return false;
  return tasks.some((task) => {
    const pin = resolvePersistedMindmapPin(task.map_x, task.map_y);
    return pin !== undefined && pin.x > LEGACY_MINDMAP_PIN_MAX + 400;
  });
}

export function mindmapPinsAreFramedWorldSpace(
  project: Pick<import('./models').Project, 'map_x' | 'map_y'>,
  tasks: Pick<ProjectTask, 'map_x' | 'map_y'>[],
): boolean {
  return !mindmapPinsUseLegacyPreFrameSpace(project, tasks);
}

export function tasksHaveCollidingMindmapPins(
  tasks: Pick<ProjectTask, 'map_x' | 'map_y'>[],
): boolean {
  const seen = new Set<string>();
  for (const task of tasks) {
    const pin = resolvePersistedMindmapPin(task.map_x, task.map_y);
    if (!pin) continue;
    const key = `${pin.x},${pin.y}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

export function projectOrTasksNeedMindmapRelayout(
  project: Pick<import('./models').Project, 'map_x' | 'map_y'>,
  tasks: Pick<ProjectTask, 'map_x' | 'map_y'>[],
): boolean {
  if (isMindmapPinSentinel(project.map_x, project.map_y)) return true;
  if (tasks.some((task) => isMindmapPinSentinel(task.map_x, task.map_y))) return true;
  if (tasksHaveCollidingMindmapPins(tasks)) return true;
  if (mindmapPinsUseLegacyPreFrameSpace(project, tasks)) return true;
  if (projectAndTasksMindmapSpaceMismatch(project, tasks)) return true;
  return false;
}

export type CardinalDirection = 'north' | 'south' | 'east' | 'west';

const CARDINAL_UNIT: Record<CardinalDirection, { ux: number; uy: number }> = {
  north: { ux: 0, uy: -1 },
  south: { ux: 0, uy: 1 },
  east: { ux: 1, uy: 0 },
  west: { ux: -1, uy: 0 },
};

const CARDINAL_ORDER: CardinalDirection[] = ['north', 'east', 'south', 'west'];

export function cardinalAnchor(node: MindmapNode, direction: CardinalDirection): { x: number; y: number } {
  const { ux, uy } = CARDINAL_UNIT[direction];
  return borderPoint(node, ux, uy);
}

export function pickNorthWestCorner(
  node: MindmapNode,
  worldX: number,
  worldY: number,
  thresholdPx: number,
): boolean {
  const cornerX = node.x - node.width / 2;
  const cornerY = node.y - node.height / 2;
  return Math.hypot(worldX - cornerX, worldY - cornerY) <= thresholdPx;
}

export const CONNECT_ARROW_LENGTH_PX = 100;

/** Point `distancePx` outward from the side anchor (used for initial connection arrow). */
export function offsetFromCardinal(
  node: MindmapNode,
  direction: CardinalDirection,
  distancePx: number,
): { x: number; y: number } {
  const anchor = cardinalAnchor(node, direction);
  const { ux, uy } = CARDINAL_UNIT[direction];
  return { x: anchor.x + ux * distancePx, y: anchor.y + uy * distancePx };
}

/**
 * Hover band for the connect control: middle 40–60% of a side, up to `outsidePx` outside the node.
 */
export function pickConnectHoverSide(
  node: MindmapNode,
  worldX: number,
  worldY: number,
  outsidePx = 10,
): CardinalDirection | null {
  const bounds = mindmapNodeBounds(node);
  const insideX = worldX > bounds.left && worldX < bounds.right;
  const insideY = worldY > bounds.top && worldY < bounds.bottom;
  if (insideX && insideY) return null;

  const midXMin = bounds.left + node.width * 0.4;
  const midXMax = bounds.left + node.width * 0.6;
  const midYMin = bounds.top + node.height * 0.4;
  const midYMax = bounds.top + node.height * 0.6;

  if (worldX >= midXMin && worldX <= midXMax) {
    if (worldY >= bounds.top - outsidePx && worldY <= bounds.top) return 'north';
    if (worldY >= bounds.bottom && worldY <= bounds.bottom + outsidePx) return 'south';
  }
  if (worldY >= midYMin && worldY <= midYMax) {
    if (worldX >= bounds.right && worldX <= bounds.right + outsidePx) return 'east';
    if (worldX >= bounds.left - outsidePx && worldX <= bounds.left) return 'west';
  }
  return null;
}

export function pickCardinalEdge(
  node: MindmapNode,
  worldX: number,
  worldY: number,
  thresholdPx: number,
): CardinalDirection | null {
  let best: CardinalDirection | null = null;
  let bestDistance = thresholdPx;
  for (const direction of CARDINAL_ORDER) {
    const anchor = cardinalAnchor(node, direction);
    const distance = Math.hypot(worldX - anchor.x, worldY - anchor.y);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = direction;
    }
  }
  return best;
}

/** Inset bounds where task node *centers* may sit (entire shape stays inside canvas). */
export function mindmapCanvasPlacementBounds(canvasSpan = mindmapCanvasWorldSpan()): WorldRect {
  const margin = MINDMAP_CANVAS_MARGIN_PX;
  return {
    left: margin,
    top: margin,
    right: canvasSpan - margin,
    bottom: canvasSpan - margin,
  };
}

export function mindmapNodeCenterFitsCanvas(
  x: number,
  y: number,
  width: number,
  height: number,
  canvasSpan = mindmapCanvasWorldSpan(),
): boolean {
  const bounds = mindmapNodeBounds({
    id: '',
    kind: 'task',
    shape: 'code',
    label: '',
    x,
    y,
    width,
    height,
  });
  const inner = mindmapCanvasPlacementBounds(canvasSpan);
  return bounds.left >= inner.left
    && bounds.right <= inner.right
    && bounds.top >= inner.top
    && bounds.bottom <= inner.bottom;
}

/**
 * Single entry point for persisting or computing a task center on the mindmap.
 * Clamps so the full task shape stays inside the world canvas.
 */
export function placeTaskOnMindmap(
  x: number,
  y: number,
  size: { width: number; height: number },
  canvasSpan = mindmapCanvasWorldSpan(),
): { x: number; y: number } {
  const inner = mindmapCanvasPlacementBounds(canvasSpan);
  const halfW = size.width / 2;
  const halfH = size.height / 2;
  const minCx = inner.left + halfW;
  const maxCx = inner.right - halfW;
  const minCy = inner.top + halfH;
  const maxCy = inner.bottom - halfH;
  const cx = minCx > maxCx
    ? canvasSpan / 2
    : Math.min(maxCx, Math.max(minCx, x));
  const cy = minCy > maxCy
    ? canvasSpan / 2
    : Math.min(maxCy, Math.max(minCy, y));
  return { x: Math.round(cx), y: Math.round(cy) };
}

export function placeTaskOnMindmapForTask(
  x: number,
  y: number,
  task: Pick<ProjectTask, 'output_type' | 'node_kind'>,
  canvasSpan = mindmapCanvasWorldSpan(),
): { x: number; y: number } {
  const shape = mindmapShapeForTask(task);
  const size = mindmapNodeSize(shape);
  return placeTaskOnMindmap(x, y, size, canvasSpan);
}

function clampMindmapTaskNodesInPlace(nodes: MindmapNode[], canvasSpan: number): void {
  for (const node of nodes) {
    if (node.kind !== 'task') continue;
    const placed = placeTaskOnMindmap(
      node.x,
      node.y,
      { width: node.width, height: node.height },
      canvasSpan,
    );
    node.x = placed.x;
    node.y = placed.y;
  }
}

export function positionConnectedNode(
  source: MindmapNode,
  direction: CardinalDirection,
  gapPx = 120,
  newTaskShape: MindmapShape = 'code',
): { x: number; y: number } {
  const anchor = cardinalAnchor(source, direction);
  const { ux, uy } = CARDINAL_UNIT[direction];
  const circular = source.shape === 'project' || source.shape === 'subproject';
  const halfW = circular ? source.width / 2 : TASK_WIDTH / 2;
  const halfH = circular ? source.height / 2 : TASK_HEIGHT / 2;
  const outward = Math.max(halfW, halfH) + gapPx + (direction === 'north' || direction === 'south' ? TASK_HEIGHT / 2 : TASK_WIDTH / 2);
  const size = mindmapNodeSize(newTaskShape);
  return placeTaskOnMindmap(anchor.x + ux * outward, anchor.y + uy * outward, size);
}

/** Convert a pointer position inside map-stage to layout world coordinates. */
export function mindmapNodeAtPoint(nodes: MindmapNode[], x: number, y: number): MindmapNode | null {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const node = nodes[index];
    if (Math.abs(x - node.x) <= node.width / 2 && Math.abs(y - node.y) <= node.height / 2) {
      return node;
    }
  }
  return null;
}

/** Client rect of the map stage (`Element.getBoundingClientRect()` is compatible). */
export interface MapStageClientRect {
  left: number;
  top: number;
}

export function pointerToWorld(
  clientX: number,
  clientY: number,
  stageRect: MapStageClientRect,
  scrollLeft: number,
  scrollTop: number,
  zoom: number,
): { x: number; y: number } {
  const localX = clientX - stageRect.left + scrollLeft;
  const localY = clientY - stageRect.top + scrollTop;
  return { x: localX / zoom, y: localY / zoom };
}

export interface WorldRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function mindmapNodeBounds(node: MindmapNode): WorldRect {
  const halfW = node.width / 2;
  const halfH = node.height / 2;
  return {
    left: node.x - halfW,
    top: node.y - halfH,
    right: node.x + halfW,
    bottom: node.y + halfH,
  };
}

export function normalizeWorldRect(x1: number, y1: number, x2: number, y2: number): WorldRect {
  return {
    left: Math.min(x1, x2),
    top: Math.min(y1, y2),
    right: Math.max(x1, x2),
    bottom: Math.max(y1, y2),
  };
}

export function worldRectsIntersect(left: WorldRect, right: WorldRect): boolean {
  return left.left <= right.right
    && left.right >= right.left
    && left.top <= right.bottom
    && left.bottom >= right.top;
}

export function mindmapNodesInWorldRect(nodes: MindmapNode[], rect: WorldRect): string[] {
  return nodes
    .filter((node) => worldRectsIntersect(mindmapNodeBounds(node), rect))
    .map((node) => node.id);
}

export function mindmapNodesWorldExtent(nodes: MindmapNode[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const bounds = mindmapNodeBounds(node);
    minX = Math.min(minX, bounds.left);
    minY = Math.min(minY, bounds.top);
    maxX = Math.max(maxX, bounds.right);
    maxY = Math.max(maxY, bounds.bottom);
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return { minX, minY, maxX, maxY };
}

/** Move (and scale uniformly about the project) so the graph is centered and fits the canvas. */
export function applyMindmapCanvasFrame(nodes: MindmapNode[], canvasSpan: number): void {
  const margin = MINDMAP_CANVAS_MARGIN_PX;
  const project = nodes.find((node) => node.id === 'project');
  if (!project) return;
  const target = canvasSpan / 2;
  const dx = target - project.x;
  const dy = target - project.y;
  for (const node of nodes) {
    node.x += dx;
    node.y += dy;
  }

  const inner = canvasSpan - margin * 2;
  let extent = mindmapNodesWorldExtent(nodes);
  let width = extent.maxX - extent.minX;
  let height = extent.maxY - extent.minY;
  const scale = Math.min(1, inner / Math.max(width, 1), inner / Math.max(height, 1));
  if (scale < 1) {
    const cx = project.x;
    const cy = project.y;
    for (const node of nodes) {
      node.x = cx + (node.x - cx) * scale;
      node.y = cy + (node.y - cy) * scale;
    }
  }
}

export function layoutMindmap(
  title: string,
  tasks: ProjectTask[],
  projectPin?: { x: number; y: number },
  projectStatus?: TaskStatus,
  graphEdges?: TaskGraphEdge[],
  options?: LayoutMindmapOptions,
): MindmapLayout {
  const byId = new Map(tasks.map((task) => [task.task_id, task]));
  const depth = depthByNormalLinks(tasks);
  const depthOf = (taskId: string): number => depth.get(taskId) ?? 0;

  const rootIds = new Set(rootTaskIds(tasks));
  const direct = tasks
    .filter((task) => rootIds.has(task.task_id))
    .sort((left, right) => left.order - right.order || left.title.localeCompare(right.title));
  const angleOf = new Map<string, number>();
  const rootCount = Math.max(direct.length, 1);
  const rootStep = (Math.PI * 2) / rootCount;
  const rootStart = -Math.PI / 2 - ((rootCount - 1) * rootStep) / 2;
  direct.forEach((task, index) => {
    angleOf.set(task.task_id, rootStart + index * rootStep);
  });

  const childrenOf = new Map<string, ProjectTask[]>();
  for (const task of tasks) {
    for (const childId of normalChildIds(task, byId)) {
      const child = byId.get(childId);
      if (!child) continue;
      const children = childrenOf.get(task.task_id) ?? [];
      children.push(child);
      childrenOf.set(task.task_id, children);
    }
  }
  const placed = new Set(direct.map((task) => task.task_id));
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const [parentId, children] of childrenOf) {
      if (!angleOf.has(parentId)) continue;
      children.sort((left, right) => left.order - right.order || left.title.localeCompare(right.title));
      const base = angleOf.get(parentId) ?? 0;
      children.forEach((child, index) => {
        if (placed.has(child.task_id)) return;
        const offset = children.length === 1 ? 0.35 : (index - (children.length - 1) / 2) * 0.42;
        angleOf.set(child.task_id, base + offset);
        placed.add(child.task_id);
        progressed = true;
      });
    }
  }
  tasks.filter((task) => !angleOf.has(task.task_id)).forEach((task, index) => {
    angleOf.set(task.task_id, index * 0.7);
  });

  const defaultCenter = mindmapCanvasCenter();
  const resolvedProjectPin = resolvePersistedMindmapPin(projectPin?.x, projectPin?.y);
  let projectX = resolvedProjectPin?.x ?? defaultCenter.x;
  let projectY = resolvedProjectPin?.y ?? defaultCenter.y;
  if (
    options?.useFramedCoordinates
    && resolvedProjectPin
    && resolvedProjectPin.x < LEGACY_MINDMAP_PIN_MAX
    && resolvedProjectPin.y < LEGACY_MINDMAP_PIN_MAX
  ) {
    projectX = defaultCenter.x;
    projectY = defaultCenter.y;
  }
  const minCanvasSpan = mindmapCanvasWorldSpan();
  const usedPinKeys = new Set<string>();
  const nodes: MindmapNode[] = [{
    id: 'project',
    kind: 'project',
    shape: 'project',
    label: title || 'Project',
    status: projectStatus,
    x: projectX,
    y: projectY,
    width: PROJECT_RADIUS * 2,
    height: PROJECT_RADIUS * 2,
  }];
  for (const task of tasks) {
    const radius = 200 + depthOf(task.task_id) * 150;
    const angle = angleOf.get(task.task_id) ?? 0;
    const pin = resolvePersistedMindmapPin(task.map_x, task.map_y);
    let pinned = pin !== undefined;
    if (pinned && pin) {
      const pinKey = `${pin.x},${pin.y}`;
      if (usedPinKeys.has(pinKey)) {
        pinned = false;
      } else {
        usedPinKeys.add(pinKey);
      }
    }
    const shape: MindmapShape = mindmapShapeForTask(task);
    const size = mindmapNodeSize(shape);
    const pinCoords = pinned && pin ? pin : null;
    const rawX = pinCoords ? pinCoords.x : projectX + Math.cos(angle) * radius;
    const rawY = pinCoords ? pinCoords.y : projectY + Math.sin(angle) * radius;
    const placed = placeTaskOnMindmap(rawX, rawY, size, minCanvasSpan);
    nodes.push({
      id: task.task_id,
      kind: 'task',
      shape,
      label: task.title,
      status: task.status,
      x: placed.x,
      y: placed.y,
      width: size.width,
      height: size.height,
    });
  }
  separateUnpinned(nodes, tasks);
  clampMindmapTaskNodesInPlace(nodes, minCanvasSpan);
  if (!options?.useFramedCoordinates) {
    applyMindmapCanvasFrame(nodes, minCanvasSpan);
    clampMindmapTaskNodesInPlace(nodes, minCanvasSpan);
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const project = nodeById.get('project');
  const edges: MindmapEdge[] = [];
  if (project) {
    for (const task of direct) {
      const target = nodeById.get(task.task_id);
      if (target) edges.push(drawEdge('project-root', project, target, 'solid'));
    }
  }
  if (graphEdges?.length) {
    for (const edge of graphEdges) {
      const from = nodeById.get(edge.from_task_id);
      const to = nodeById.get(edge.to_task_id);
      if (!from || !to || from.id === to.id) continue;
      const linkKind = mindmapKindForGraphEdge(edge.kind);
      edges.push(drawEdge(linkKind, from, to, mindmapStrokeForGraphEdgeKind(edge.kind)));
    }
  } else {
    for (const task of tasks) {
      const parent = nodeById.get(task.task_id);
      if (!parent) continue;
      for (const childId of normalChildIds(task, byId)) {
        const child = nodeById.get(childId);
        if (!child || child.id === parent.id) continue;
        edges.push(drawEdge('child', parent, child, 'solid'));
      }
      for (const siblingId of siblingDependencyIds(task)) {
        const sibling = nodeById.get(siblingId);
        if (!sibling || sibling.id === parent.id) continue;
        edges.push(drawEdge('sibling', parent, sibling, 'dotted'));
      }
    }
  }
  sanitizeMindmapLayout(nodes, edges);

  return {
    width: minCanvasSpan,
    height: minCanvasSpan,
    nodes,
    edges,
  };
}

/** Ensure SVG line attrs and node positions are finite (avoids setAttribute NaN errors). */
export function sanitizeMindmapLayout(nodes: MindmapNode[], edges: MindmapEdge[]): void {
  const center = mindmapCanvasCenter();
  for (const node of nodes) {
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
      node.x = center.x;
      node.y = center.y;
    }
    if (!Number.isFinite(node.width) || node.width <= 0) {
      node.width = TASK_WIDTH;
    }
    if (!Number.isFinite(node.height) || node.height <= 0) {
      node.height = TASK_HEIGHT;
    }
  }
  for (const edge of edges) {
    if (!Number.isFinite(edge.x1)) edge.x1 = center.x;
    if (!Number.isFinite(edge.y1)) edge.y1 = center.y;
    if (!Number.isFinite(edge.x2)) edge.x2 = center.x;
    if (!Number.isFinite(edge.y2)) edge.y2 = center.y;
  }
}

/** Attribute strings safe for SVG `<line [attr.x1]>` bindings. */
export function mindmapEdgeSvgAttributes(edge: MindmapEdge): {
  x1: string;
  y1: string;
  x2: string;
  y2: string;
} {
  const round = (value: number) => (Number.isFinite(value) ? String(Math.round(value)) : '0');
  return {
    x1: round(edge.x1),
    y1: round(edge.y1),
    x2: round(edge.x2),
    y2: round(edge.y2),
  };
}

function separateUnpinned(nodes: MindmapNode[], tasks: ProjectTask[]): void {
  const pinned = new Set(tasks.filter((task) => taskHasPersistedMindmapPin(task)).map((task) => task.task_id));
  for (let pass = 0; pass < 8; pass += 1) {
    for (const node of nodes) {
      if (node.shape === 'project' || pinned.has(node.id)) continue;
      for (const other of nodes) {
        if (other === node) continue;
        const dx = node.x - other.x;
        const dy = node.y - other.y;
        const distance = Math.hypot(dx, dy) || 1;
        const needed = (node.width + other.width) / 2 + 28;
        if (distance >= needed) continue;
        const push = (needed - distance) / distance;
        node.x += dx * push;
        node.y += dy * push;
      }
    }
  }
}

function mindmapKindForGraphEdge(kind: TaskGraphEdge['kind']): MindmapLinkKind {
  if (kind === 'tree') return 'child';
  if (kind === 'fork' || kind === 'join' || kind === 'cycle' || kind === 'ordering') return kind;
  return 'sibling';
}

/**
 * Mindmap strokes:
 * - solid: parent→child flow (tree, fork, join) — outputs feed inputs on the dependency edge
 * - dashed: rework / back-control (cycle), e.g. critique fail → upstream work
 * - dotted: execution hints only (ordering, cross-graph sibling) — considered for scheduling/scope,
 *   not treated as an output→input dependency between the linked tasks
 */
export function mindmapStrokeForGraphEdgeKind(kind: TaskGraphEdge['kind']): MindmapLineStroke {
  if (kind === 'tree' || kind === 'fork' || kind === 'join') return 'solid';
  if (kind === 'cycle') return 'dashed';
  if (kind === 'ordering') return 'dotted';
  return 'dotted';
}

export function mindmapStrokeForLinkKind(kind: MindmapLinkKind): MindmapLineStroke {
  if (kind === 'child' || kind === 'project-root' || kind === 'fork' || kind === 'join') return 'solid';
  if (kind === 'cycle') return 'dashed';
  return 'dotted';
}

function drawEdge(
  kind: MindmapLinkKind,
  from: MindmapNode,
  to: MindmapNode,
  stroke: MindmapLineStroke,
): MindmapEdge {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  let length = Math.hypot(dx, dy);
  let ux = length > 1e-6 ? dx / length : 1;
  let uy = length > 1e-6 ? dy / length : 0;
  if (!Number.isFinite(ux) || !Number.isFinite(uy)) {
    ux = 1;
    uy = 0;
    length = 1;
  }
  const start = borderPoint(from, ux, uy);
  const end = borderPoint(to, -ux, -uy);
  return {
    kind,
    from: from.id,
    to: to.id,
    stroke,
    x1: start.x,
    y1: start.y,
    x2: end.x - ux * 6,
    y2: end.y - uy * 6,
  };
}

function borderPoint(node: MindmapNode, ux: number, uy: number): { x: number; y: number } {
  let dirX = ux;
  let dirY = uy;
  if (!Number.isFinite(dirX) || !Number.isFinite(dirY) || (dirX === 0 && dirY === 0)) {
    dirX = 1;
    dirY = 0;
  }
  const baseX = Number.isFinite(node.x) ? node.x : mindmapCanvasCenter().x;
  const baseY = Number.isFinite(node.y) ? node.y : mindmapCanvasCenter().y;
  if (node.shape === 'project' || node.shape === 'subproject') {
    const radius = node.width / 2;
    return { x: baseX + dirX * radius, y: baseY + dirY * radius };
  }
  const halfWidth = node.width / 2;
  const halfHeight = node.height / 2;
  if (node.shape === 'decision') {
    const denom = Math.abs(dirX) / halfWidth + Math.abs(dirY) / halfHeight;
    const scale = denom > 0 ? 1 / denom : halfWidth;
    return { x: baseX + dirX * scale, y: baseY + dirY * scale };
  }
  if (node.shape === 'architect') {
    const scaleX = dirX === 0 ? halfWidth : halfWidth / Math.abs(dirX);
    const scaleY = dirY === 0 ? halfHeight * 0.92 : (halfHeight * 0.92) / Math.abs(dirY);
    const scale = Math.min(scaleX, scaleY);
    return { x: baseX + dirX * scale, y: baseY + dirY * scale };
  }
  const scaleX = dirX === 0 ? halfWidth : halfWidth / Math.abs(dirX);
  const scaleY = dirY === 0 ? halfHeight : halfHeight / Math.abs(dirY);
  const scale = Math.min(scaleX, scaleY);
  return { x: baseX + dirX * scale, y: baseY + dirY * scale };
}
