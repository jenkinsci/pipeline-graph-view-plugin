import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  Result,
  StageInfo,
} from "../../../pipeline-graph-view/pipeline-graph/main/PipelineGraphModel.tsx";
import { RunInfo } from "./MultiPipelineGraphModel.ts";
import SingleRun from "./SingleRun.tsx";

const preferences = vi.hoisted(() => ({ topLevelStagesOnly: false }));
const graphStages = vi.hoisted(() => ({ current: [] as StageInfo[] }));

vi.mock("../../../common/user/user-preferences-provider.tsx", () => ({
  useUserPreferences: () => ({
    showNames: false,
    setShowNames: () => {},
    showDurations: false,
    setShowDurations: () => {},
    topLevelStagesOnly: preferences.topLevelStagesOnly,
    setTopLevelStagesOnly: () => {},
  }),
}));

vi.mock(
  "../../../pipeline-graph-view/pipeline-graph/main/PipelineGraph.tsx",
  () => ({
    PipelineGraph: ({ stages }: { stages: StageInfo[] }) => {
      graphStages.current = stages;
      return null;
    },
  }),
);

function stage(
  id: number,
  name: string,
  state: Result,
  children: StageInfo[] = [],
): StageInfo {
  return {
    id,
    name,
    title: name,
    state,
    type: children.length > 0 ? "STAGE" : "PARALLEL",
    children,
    pauseDurationMillis: 0,
    startTimeMillis: 0,
    agent: "",
    url: "",
  };
}

// A running stage with one branch that has already finished as unstable.
const stages = [
  stage(1, "Deploy", Result.running, [
    stage(2, "Branch A", Result.unstable),
    stage(3, "Branch B", Result.running),
  ]),
];

vi.mock("../../../common/tree-api.ts", () => ({
  default: () => ({ run: { stages, complete: false } }),
}));

const run: RunInfo = {
  id: "1",
  displayName: "#1",
  timestamp: 0,
  duration: 0,
  changesCount: 0,
  result: Result.running,
  building: true,
};

function renderSingleRun() {
  render(<SingleRun run={run} currentJobPath="/job/test/" />);
  return graphStages.current;
}

// The summary card picks which stages to collapse in the layout, breadth-first
// by the space it has (see selectCollapsedStages), so SingleRun hands the run's
// own stages to the graph in both modes.
describe("SingleRun", () => {
  beforeEach(() => {
    window.localStorage.clear();
    // A stage collapsed on the Stages page must not change the summary card.
    window.localStorage.setItem("pgv.collapsedStages/job/test", "[1]");
  });

  it("passes the run's own stages to the graph by default", () => {
    preferences.topLevelStagesOnly = false;

    const [deploy] = renderSingleRun();

    expect(deploy.children.map((child) => child.name)).toEqual([
      "Branch A",
      "Branch B",
    ]);
    expect(deploy.state).toBe(Result.running);
  });

  it("keeps each stage's own state when showing top-level stages only", () => {
    preferences.topLevelStagesOnly = true;

    const [deploy] = renderSingleRun();

    expect(deploy.state).toBe(Result.running);
  });
});
