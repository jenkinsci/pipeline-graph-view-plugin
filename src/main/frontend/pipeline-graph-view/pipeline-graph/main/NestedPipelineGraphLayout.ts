import { LocalizedMessageKey, Messages } from "../../../common/i18n/index.ts";
import {
  CompositeConnection,
  ConnectionEdge,
  debugPipelineGraph,
  GraphNode,
  LayoutInfo,
  NodeLabelInfo,
  PositionedGraph,
  Result,
  StageInfo,
} from "./PipelineGraphModel.tsx";
import {
  collapseSelectiveStages,
  collectParentStageIds,
} from "./support/useCollapsedStages.ts";

export const DEFAULT_MAX_COLUMNS_WHEN_COLLAPSED = 13;

export function nestedGraphLayout(
  currentRunPath: string,
  stages: Array<StageInfo>,
  layout: LayoutInfo,
  collapsed: boolean,
  messages: Messages,
  showNames: boolean,
  showDurations: boolean,
  maxColumnsWhenCollapsed: number = DEFAULT_MAX_COLUMNS_WHEN_COLLAPSED,
  topLevelStagesOnly: boolean = false,
): PositionedGraph {
  const graphSpacingX = layout.nodeSpacingH / 4;
  const startEndReducedSpacing = Math.floor(layout.nodeSpacingH * 0.3);
  const root: GraphNode = {
    ...baseGraphNode(layout),
    shiftX: graphSpacingX,
    isPlaceholder: true,
    isHidden: true,
    type: "root",
    name: "Root",
    key: "root",
    id: -42,
    children: [
      {
        ...baseGraphNode(layout, showNames),
        width: layout.nodeSpacingH - startEndReducedSpacing,
        isPlaceholder: true,
        type: "start",
        name: messages.format(LocalizedMessageKey.start),
        key: "start-node",
        id: -1,
        url: `${currentRunPath}stages/?selected-node=-1`,
      },
    ],
  };

  if (collapsed) {
    buildGraphCollapsed(
      stages,
      root,
      layout,
      showNames,
      showDurations,
      maxColumnsWhenCollapsed,
      topLevelStagesOnly,
    );
  } else {
    buildGraphNested(root, stages, layout, false);
  }

  root.children.push({
    ...baseGraphNode(layout, showNames),
    width: graphSpacingX,
    shiftX: -startEndReducedSpacing,
    isPlaceholder: true,
    type: "end",
    name: messages.format(LocalizedMessageKey.end),
    key: "end-node",
    id: -3,
  });
  root.y = root.shiftY + layout.nodeRadius;
  root.width =
    root.shiftX + sumGraphNodeProp(root, "width") - startEndReducedSpacing;
  root.x += layout.graphSpacingLeft;
  root.y += layout.graphSpacingTop;
  const measuredWidth = root.x + root.width + layout.graphSpacingRight;
  const measuredHeight = root.y + root.height + layout.graphSpacingBottom;

  computePositions(root, 0, layout);
  const connections = computeConnections(root);
  const nodes = flattenGraph(root);
  const visibleNodes = nodes.filter((node) => !node.isHidden);
  const smallLabels = computeSmallLabels(nodes);
  const branchLabels = computeBranchLabels(nodes, layout);
  const bigLabels = computeBigLabels(nodes, layout);
  const timings = computeTimingsLabels(nodes, layout);

  if (debugPipelineGraph) printDebugInfo(stages, root, nodes, connections);
  return {
    nodes: debugPipelineGraph ? nodes : visibleNodes,
    allNodes: nodes,
    connections,
    smallLabels,
    bigLabels,
    branchLabels,
    timings,
    measuredWidth,
    measuredHeight,
  };
}

function flattenGraph(node: GraphNode): GraphNode[] {
  return [node, ...node.children.flatMap(flattenGraph)];
}

function floorToMultipleOf(n: number, multiple: number): number {
  return Math.floor(n / multiple) * multiple;
}

function roundToMultipleOf(n: number, multiple: number): number {
  return Math.round(n / multiple) * multiple;
}

function centerOfNode(node: GraphNode, layout: LayoutInfo) {
  if (node.isPlaceholder) return node.x;
  return (
    node.x +
    roundToMultipleOf(
      (node.width - (node.hasStageEnd ? layout.nodeSpacingH / 2 : 0)) / 2,
      layout.nodeSpacingH / 2,
    ) -
    layout.nodeSpacingH / 2
  );
}

function sumGraphNodeProp(
  node: GraphNode,
  prop: "width" | "shiftY" | "height" | "shiftX",
): number {
  return node.children.reduce((sum, c) => sum + c[prop], 0);
}

function maxGraphNodeProp(
  node: GraphNode,
  prop: "width" | "shiftY" | "height" | "shiftX",
): number {
  return Math.max(node[prop], ...node.children.map((c) => c[prop]));
}

/**
 * Whether a stage gets its own column in the collapsed (summary) layout.
 *
 * A stage that only wraps parallel branches is represented by its branches. The
 * branches themselves always keep their column: the stages inside them often
 * share the same names (e.g. "Compile" and "Test" for every platform), so they
 * cannot be told apart without the branch name. A stage without children, such as
 * a collapsed one, has nothing else to represent it.
 */
function isShownWhenCollapsed(stage: StageInfo, level: number): boolean {
  if (stage.children.length === 0 || stage.type === "PARALLEL") return true;
  if (level > 1) return stage.type !== "PARALLEL_BLOCK";
  return stage.children[0].type !== "PARALLEL";
}

function collectCollapsedStages(
  collapsedStages: StageInfo[],
  stages: StageInfo[],
  level: number,
) {
  for (const stage of stages) {
    if (isShownWhenCollapsed(stage, level)) {
      collapsedStages.push(stage);
    }
    collectCollapsedStages(collapsedStages, stage.children, level + 1);
  }
}

/**
 * All stages the collapsed layout would show given unlimited space, named by
 * their path. Parallel blocks only have a generated name, so it is left out.
 */
function collectStagesWithPath(
  stages: StageInfo[],
  level: number = 0,
  parentPath: string = "",
): StageInfo[] {
  return stages.flatMap((stage) => {
    const name = parentPath + stage.name;
    const path = stage.type === "PARALLEL_BLOCK" ? parentPath : `${name} / `;
    const nested = collectStagesWithPath(stage.children, level + 1, path);
    return isShownWhenCollapsed(stage, level)
      ? [{ ...stage, name }, ...nested]
      : nested;
  });
}

interface CollapsedStages {
  /** Stages with their own column. */
  visible: StageInfo[];
  /** Stages left out for lack of space, listed by the counter node. */
  overflow: StageInfo[];
}

/**
 * Linearize the stages for the collapsed (summary) layout so that they fit
 * into the given number of columns.
 *
 * All top-level stages are shown first. Nested stages are then expanded
 * breadth-first, one level at a time and in stage order, as long as the
 * result still fits. A level is only expanded once every stage on the level
 * above it was expanded. Stages that stay collapsed are shown as a single
 * column with the aggregated state of their children.
 *
 * When any stage is left out, one column is reserved for the counter node.
 */
export function selectCollapsedStages(
  stages: StageInfo[],
  maxColumns: number,
): CollapsedStages {
  const allStages = collectStagesWithPath(stages);
  const availableColumns =
    allStages.length > maxColumns ? maxColumns - 1 : maxColumns;

  const collapsedIds = collectParentStageIds(stages);
  let columns = stages.length;
  let level = stages;
  let depth = 0;
  while (level.length > 0) {
    const nextLevel: StageInfo[] = [];
    let levelFullyExpanded = true;
    for (const stage of level) {
      if (stage.children.length === 0) continue;
      // Expanding replaces the stage by its children, or adds the children
      // after the stage when the stage keeps its own column.
      const extraColumns =
        stage.children.length - (isShownWhenCollapsed(stage, depth) ? 0 : 1);
      if (columns + extraColumns > availableColumns) {
        levelFullyExpanded = false;
        continue;
      }
      columns += extraColumns;
      collapsedIds.delete(stage.id);
      nextLevel.push(...stage.children);
    }
    if (!levelFullyExpanded) break;
    level = nextLevel;
    depth++;
  }

  const collapsedStages: StageInfo[] = [];
  collectCollapsedStages(
    collapsedStages,
    collapseSelectiveStages(stages, collapsedIds),
    0,
  );
  const visible = collapsedStages.slice(0, availableColumns);
  const visibleIds = new Set(visible.map((stage) => stage.id));
  return {
    visible,
    overflow: allStages.filter((stage) => !visibleIds.has(stage.id)),
  };
}

/**
 * Nested stages are not shown in top-level-only mode, so drop them. This also
 * hides the collapse badge, which would have nothing to collapse here. The user
 * chose to hide them, so they are not part of the overflow either.
 */
function selectTopLevelStages(
  stages: StageInfo[],
  maxColumns: number,
): CollapsedStages {
  const topLevelStages = stages.map((stage) => ({
    ...stage,
    children: [],
    collapsedChildCount: undefined,
  }));
  const availableColumns =
    stages.length > maxColumns ? maxColumns - 1 : maxColumns;
  return {
    visible: topLevelStages.slice(0, availableColumns),
    overflow: topLevelStages.slice(availableColumns),
  };
}

function buildGraphCollapsed(
  stages: StageInfo[],
  root: GraphNode,
  layout: LayoutInfo,
  showNames: boolean,
  showDurations: boolean,
  maxColumnsWhenCollapsed: number,
  topLevelStagesOnly: boolean,
) {
  const { visible, overflow } = topLevelStagesOnly
    ? selectTopLevelStages(stages, maxColumnsWhenCollapsed)
    : selectCollapsedStages(stages, maxColumnsWhenCollapsed);

  root.children.push(
    ...visible.map((stage: StageInfo) => ({
      ...makeNodeForStage(stage, layout, showNames),
      hasTiming: showDurations,
    })),
  );
  if (overflow.length > 0) {
    root.children.push({
      ...baseGraphNode(layout),
      isPlaceholder: true,
      type: "counter",
      name: "Counter",
      key: "counter-node",
      id: -2,
      stages: overflow,
    });
  }

  root.shiftY = maxGraphNodeProp(root, "shiftY");
}

function buildGraphNested(
  node: GraphNode,
  stages: StageInfo[],
  layout: LayoutInfo,
  isLast: boolean,
) {
  if (node.isSkipped || stages.length === 0) return;
  for (let [idx, stage] of stages.entries()) {
    const isLast = idx === stages.length - 1;
    const isParallel = stage.type === "PARALLEL";
    const hasChildren = stage.children.length > 0;
    let hasParallel = hasChildren && stage.children[0].type === "PARALLEL";
    if (isParallel && hasParallel) {
      // Turn PARALLEL -> PARALLEL into PARALLEL -> PARALLEL_BLOCK -> PARALLEL.
      // This allows for a stage-end node to be inserted after the parallel children.
      // PARALLEL[PARALLEL, ...] -> PARALLEL[PARALLEL_BLOCK[PARALLEL, ...],stage-end]
      // Which in turn lets us connect the nested parallel children together before connecting the stage-end to the parents next node.
      stage = {
        ...stage,
        id: -stage.id,
        children: [{ ...stage, type: "PARALLEL_BLOCK" }],
      };
      hasParallel = false;
    }
    const isNestedParallel =
      isParallel &&
      stage.children.length > 0 &&
      stage.children[0].children.length > 0 &&
      stage.children[0].children[0].type === "PARALLEL" &&
      stage.name === stage.children[0].name;
    const isSkipped = stage.state === Result.skipped;
    const firstChildIsSkipped =
      effectiveFirstChildStage(stage.children)?.state === Result.skipped;

    const hasBranchLabel =
      isParallel &&
      hasChildren &&
      // Do not add a branch label on the parent of a nested parallel. Instead, show a big label on the nested parallel block.
      !isNestedParallel;
    const isHidden = hasBranchLabel || hasChildren || isNestedParallel;
    const hasBigLabel =
      hasParallel ||
      (stage.type === "STAGE" && hasChildren && !hasBranchLabel) ||
      // Do not add a big label to parallel skipped stages. Only use one when we show a "skipped", curved connection.
      (isSkipped && !isParallel);
    const hasSmallLabel = !isHidden && !hasBigLabel;
    const childNode: GraphNode = {
      ...makeNodeForStage(stage, layout),
      isNestedParallel,
      isParallel,
      isSkipped,
      isHidden,
      hasParallel,
      hasBranchLabel,
      hasBigLabel,
      hasSmallLabel,
      firstChildIsSkipped,
    };
    buildGraphNested(childNode, stage.children, layout, isLast);
    if (isParallel && idx > 0) childNode.shiftY += layout.labelOffsetV;
    if (hasBigLabel) childNode.shiftY += layout.labelOffsetV;
    childNode.allChildrenSkipped =
      childNode.hasParallel && !childNode.children.some((c) => !c.isSkipped);
    node.children.push(childNode);
  }
  // Two phased approach as we need to detect if any sibling has a branch label -> node will need to make space.
  const anyChildHasBranchLabel =
    node.hasParallel && node.children.some((c) => c.hasBranchLabel);
  for (const childNode of node.children) {
    if (
      (childNode.isNestedParallel && !anyChildHasBranchLabel) ||
      (childNode.hasParallel &&
        childNode.children.some((c) => c.hasBranchLabel))
    ) {
      // - Nested parallel children (unless a sibling already added spacing on the parent), avoid collapsing curves.
      // - Any of its children has branch label, make space for branch labels.
      childNode.shiftX += layout.nodeSpacingH;
      childNode.width += layout.nodeSpacingH;
    }
  }
  if (node.hasParallel) {
    // Move shiftY from first parallel child up one level.
    const inheritedShift = node.children[0].shiftY;
    node.shiftY = inheritedShift;
    node.width = maxGraphNodeProp(node, "width");
    node.height =
      sumGraphNodeProp(node, "height") +
      sumGraphNodeProp(node, "shiftY") -
      inheritedShift;
  } else {
    node.width = sumGraphNodeProp(node, "width");
    node.height = maxGraphNodeProp(node, "height");
    node.shiftY = maxGraphNodeProp(node, "shiftY");
  }
  const last = node.children[node.children.length - 1];
  node.hasStageEnd =
    !node.hasParallel &&
    (isLast || node.isParallel) &&
    (last.isSkipped || last.hasParallel);
  if (node.hasStageEnd) {
    // - Add a dummy node to "close" the skipped curve before closing the stage.
    // - Add a dummy node to "close" the parallel curve of the child.
    // In both cases, the dummy node will be the new stage end that is connected to the next node.
    node.width += layout.nodeSpacingH / 2;
    node.children.push({
      ...baseGraphNode(layout),
      shiftX: -layout.nodeSpacingH / 2,
      width: layout.nodeSpacingH,
      isPlaceholder: true,
      type: "stage-end",
      key: `stage_end_${node.key}`,
      name: `Stage end (${node.name})`,
      id: 1_000_000 + node.id,
      isHidden: true,
    });
  }
}

function effectiveFirstChildStage(children: StageInfo[]): StageInfo | null {
  if (children.length === 0) return null;
  if (children[0].type === "PARALLEL") return children[0];
  if (children[0].children.length === 0) return children[0];
  return effectiveFirstChildStage(children[0].children);
}

function computePositions(
  node: GraphNode,
  extraXp: number,
  layout: LayoutInfo,
) {
  if (node.children.length === 0) return;
  extraXp += node.shiftX;
  let xP = node.x + extraXp;
  let yP = node.y;
  for (const [i, child] of node.children.entries()) {
    child.x = xP;
    child.y = yP;
    let childExtraXp = 0;
    if (node.hasParallel) {
      if (i > 0) {
        // Skip first child: The entire node has been moved already by children[0].shiftY.
        child.y += child.shiftY;
        yP += child.shiftY;
      }
      yP += child.height;
      // Shift small children close to center, prefer closer to start than end.
      childExtraXp = floorToMultipleOf(
        (node.width - extraXp - child.width) / 2,
        layout.nodeSpacingH,
      );
      if (child.children.length === 0) {
        child.x += childExtraXp;
        childExtraXp = 0;
      }
    } else {
      xP += child.width;
      if (child.shiftX < 0) {
        xP += child.shiftX;
        child.x += child.shiftX;
      }
    }
    computePositions(child, childExtraXp, layout);
  }
}

function computeConnections(node: GraphNode): CompositeConnection[] {
  const connections: CompositeConnection[] = [];
  computeTailNodes(connections, node);
  return connections;
}

function resolveNestedSequentialGraphNode(node: GraphNode): GraphNode {
  // This node is a leaf.
  if (node.children.length === 0) return node;
  // Parallel nesting: Connect directly to parallel children.
  if (node.hasParallel) return node;
  // Sequential nesting with first child skipped: Connect to parent (non-skipped) before starting the skipped curve.
  if (node.firstChildIsSkipped) return node;
  // Sequential nesting: Connect directly to 1st child, recursively resolve it.
  return resolveNestedSequentialGraphNode(node.children[0]);
}

function computeTailNodes(
  connections: CompositeConnection[],
  node: GraphNode,
): GraphNode[] {
  if (node.children.length === 0) {
    return [node];
  }
  if (node.hasParallel) {
    if (node.allChildrenSkipped) {
      // Special case: a regular connection will be added around all the children.
      connections.push({
        sourceNodes: [node],
        destinationNodes: [],
        skippedNodes: [],
        hasBranchLabels: false,
      });
    }
    return node.children.flatMap((child) =>
      computeTailNodes(connections, child),
    );
  }
  // Collect nodes in a Set. With two skipped nodes next to each other, we need to deduplicate them.
  const sourceNodes = new Set<GraphNode>();
  const skippedNodes = new Set<GraphNode>();
  const connect = (
    tailNodes: GraphNode[],
    destination: GraphNode,
    ignoreSkipped?: boolean,
  ) => {
    for (const node of tailNodes) {
      if (ignoreSkipped || !node.isSkipped || node.isParallel) {
        sourceNodes.add(node);
      } else {
        skippedNodes.add(node);
      }
    }
    destination = resolveNestedSequentialGraphNode(destination);
    const destinationNodes = destination.hasParallel
      ? destination.children
      : [destination];
    if (!destinationNodes.some((n) => !n.isSkipped || n.isParallel)) {
      for (const node of destinationNodes) skippedNodes.add(node);
      return;
    }
    if (!sourceNodes.size) throw new Error("bug: empty sourceNodes");
    connections.push({
      sourceNodes: Array.from(sourceNodes),
      destinationNodes,
      skippedNodes: Array.from(skippedNodes),
      hasBranchLabels: destination.shiftX > 0, // shift curved connections
    });
    sourceNodes.clear();
    skippedNodes.clear();
  };
  if (node.isParallel || node.firstChildIsSkipped) {
    // See comments in resolveNestedSequentialGraphNode.
    connect([node], node.children[0], true);
  }
  for (let i = 0; i < node.children.length - 1; i++) {
    const childA = node.children[i];
    const childB = node.children[i + 1];
    connect(
      computeTailNodes(connections, childA),
      childB,
      // Honor skipped state per layer, but not across layers.
      childA.hasParallel,
    );
  }
  const last = node.children[node.children.length - 1];
  if (last.isSkipped) {
    return [...sourceNodes, ...skippedNodes, last];
  }
  if (skippedNodes.size > 0 || sourceNodes.size > 0) {
    throw new Error("bug: buildGraphNested did not add trailing dummy node");
  }
  return computeTailNodes(connections, last);
}

function computeSmallLabels(visibleNodes: GraphNode[]) {
  return visibleNodes
    .filter((node) => node.hasSmallLabel)
    .map((node): NodeLabelInfo => {
      return {
        x: node.x,
        y: node.y,
        text: node.name,
        key: "l_small_" + node.key,
        node,
        stage: "stage" in node ? node.stage : undefined,
      };
    });
}

function computeBranchLabels(nodes: GraphNode[], layout: LayoutInfo) {
  return nodes
    .filter((node) => node.hasBranchLabel)
    .map((node): NodeLabelInfo => {
      return {
        x: node.x - layout.nodeSpacingH,
        y: node.y,
        key: "l_branch_" + node.key,
        node,
        stage: "stage" in node ? node.stage : undefined,
        text: node.name,
      };
    });
}

function computeBigLabels(nodes: GraphNode[], layout: LayoutInfo) {
  return nodes
    .filter((node) => node.hasBigLabel)
    .map((node): NodeLabelInfo => {
      return {
        x: centerOfNode(node, layout),
        y: node.y - (node.shiftY - layout.labelOffsetV),
        key: "l_big_" + node.key,
        node,
        stage: "stage" in node ? node.stage : undefined,
        text: node.name,
      };
    });
}

function computeTimingsLabels(nodes: GraphNode[], layout: LayoutInfo) {
  return nodes
    .filter((node) => node.hasTiming)
    .map((node): NodeLabelInfo => {
      return {
        x: centerOfNode(node, layout),
        y: node.y + 55,
        node,
        stage: "stage" in node ? node.stage : undefined,
        text: "", // we take the duration from the stage itself at render time
        key: `l_t_${node.key}`,
      };
    });
}

function baseGraphNode(layout: LayoutInfo, hasBigLabel?: boolean) {
  return {
    children: [],
    x: 0,
    y: 0,
    shiftX: 0,
    shiftY: 0,
    width: layout.nodeSpacingH,
    height: layout.nodeSpacingV - layout.labelOffsetV,
    ...(hasBigLabel ? { shiftY: layout.labelOffsetV, hasBigLabel: true } : {}),
  };
}

function makeNodeForStage(
  stage: StageInfo,
  layout: LayoutInfo,
  hasBigLabel?: boolean,
): GraphNode {
  return {
    ...baseGraphNode(layout, hasBigLabel),
    name: stage.name,
    id: stage.id,
    type: "stage",
    stage,
    isPlaceholder: false,
    key: "n_" + stage.id,
  };
}

function printDebugInfo(
  newStages: Array<StageInfo>,
  root: GraphNode,
  nodes: GraphNode[],
  connections: CompositeConnection[],
) {
  console.log("JSON.stringify(newStages)", JSON.stringify(newStages));
  console.log(
    "For test snapshot",
    JSON.stringify(
      newStages.map(function forTestSnapshot(stage: StageInfo): any {
        return {
          name: stage.name,
          state: stage.state,
          id: stage.id,
          type: stage.type,
          children: stage.children.map(forTestSnapshot),
        };
      }),
    ),
  );
  console.log("newStages", newStages);
  for (const node of nodes) {
    removeFalseOptionalGraphNodeFlags(node);
  }
  console.log("graph root", root);
  console.table(
    nodes.map((n) => ({ ...n, stage: "stage" in n && n.stage.type })),
    [
      "width",
      "height",
      "shiftY",
      "shiftX",
      "x",
      "y",
      "key",
      "type",
      "hasParallel",
      "hasBranchLabel",
      "stage",
      "name",
    ],
  );

  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const joinEdges = (ee: ConnectionEdge[]) =>
    ee.map((e) => `${e.key} (${byKey.get(e.key)?.name})`).join(",");
  console.table(
    connections.map((c) => ({
      sourceNodes: joinEdges(c.sourceNodes),
      destinationNodes: joinEdges(c.destinationNodes),
      skippedNodes: joinEdges(c.skippedNodes),
      hasBranchLabels: c.hasBranchLabels,
    })),
  );
}

export function removeFalseOptionalGraphNodeFlags(node: GraphNode) {
  if (!node.allChildrenSkipped) delete node.allChildrenSkipped;
  if (!node.firstChildIsSkipped) delete node.firstChildIsSkipped;
  if (!node.hasBigLabel) delete node.hasBigLabel;
  if (!node.hasBranchLabel) delete node.hasBranchLabel;
  if (!node.hasParallel) delete node.hasParallel;
  if (!node.hasSmallLabel) delete node.hasSmallLabel;
  if (!node.hasStageEnd) delete node.hasStageEnd;
  if (!node.hasTiming) delete node.hasTiming;
  if (!node.isHidden) delete node.isHidden;
  if (!node.isNestedParallel) delete node.isNestedParallel;
  if (!node.isParallel) delete node.isParallel;
  if (!node.isSkipped) delete node.isSkipped;

  for (const [key, value] of Object.entries(node)) {
    if (key === "isPlaceholder") continue; // isPlaceholder is required.
    if (value === false) {
      throw new Error(`Bug: Missed false flag: ${key} on node`);
    }
  }
}
