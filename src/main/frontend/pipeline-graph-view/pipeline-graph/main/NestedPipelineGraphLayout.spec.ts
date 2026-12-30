/**
 * Snapshot tests for NestedPipelineGraphLayout
 *
 * The Jenkinsfiles for all the tests-suites below are located in "src/test/resources/io/jenkins/plugins/pipelinegraphview/utils".
 *
 * After making changes to the stages tree/data structure, consider loading up
 * the pipelines and updating the "raw" snapshots below:
 * 1. Create a new pipeline job for each of the pipelines listed below.
 * 2. Trigger a new run for a pipeline.
 * 3. Open the stages view with query flag "?debugPipelineGraph=1".
 * 4. In the browser console, locate the JSON blob after "For test snapshot".
 * 5. Copy and paste it into the "raw" snapshots below.
 * 6. Go to 2. with the next pipeline.
 *
 * In case there are any changes, confirm visually that these are desired:
 * Open the stages view before and after making the changes and compare them.
 * In case the changes are desired, update the vitest snapshots.
 */

import { DEFAULT_LOCALE } from "../../../common/i18n/index.ts";
import { defaultMessages } from "../../../common/i18n/messages.ts";
import {
  DEFAULT_MAX_COLUMNS_WHEN_COLLAPSED,
  nestedGraphLayout,
  removeFalseOptionalGraphNodeFlags,
  selectCollapsedStages,
} from "./NestedPipelineGraphLayout.ts";
import {
  ConnectionEdge,
  defaultLayout,
  GraphNode,
  NodeInfo,
  NodeLabelInfo,
  Result,
  StageInfo,
  StageNodeInfo,
  StageType,
} from "./PipelineGraphModel.tsx";
import { collapseSelectiveStages } from "./support/useCollapsedStages.ts";

describe("NestedPipelineGraphLayout", () => {
  describe("nestedGraphLayout", () => {
    describe("complexParallelSmokes.jenkinsfile", () => {
      const raw =
        '[{"name":"Non-Parallel Stage","state":"success","id":"6","type":"STAGE","children":[]},{"name":"Parallel Stage","state":"success","id":"12","type":"STAGE","children":[{"name":"Branch A","state":"success","id":"16","type":"PARALLEL","children":[]},{"name":"Branch B","state":"success","id":"17","type":"PARALLEL","children":[]},{"name":"Branch C","state":"success","id":"18","type":"PARALLEL","children":[{"name":"Nested 1","state":"success","id":"26","type":"STAGE","children":[]},{"name":"Nested 2","state":"success","id":"42","type":"STAGE","children":[]}]}]},{"name":"Skipped stage","state":"skipped","id":"54","type":"STAGE","children":[]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("gh771_non_wrapped_parallel.jenkinsfile", () => {
      const raw =
        '[{"name":"1","state":"success","id":"6","type":"STAGE","children":[{"name":"Parallel","state":"success","id":"7","type":"PARALLEL_BLOCK","children":[{"name":"branch 1.1","state":"success","id":"9","type":"PARALLEL","children":[]},{"name":"branch 1.2","state":"success","id":"10","type":"PARALLEL","children":[]}]},{"name":"Parallel","state":"success","id":"16","type":"PARALLEL_BLOCK","children":[{"name":"branch 2.1","state":"success","id":"18","type":"PARALLEL","children":[]},{"name":"branch 2.2","state":"success","id":"19","type":"PARALLEL","children":[]}]}]},{"name":"2","state":"success","id":"28","type":"STAGE","children":[{"name":"branch 3.1","state":"success","id":"31","type":"PARALLEL","children":[]},{"name":"branch 3.2","state":"success","id":"32","type":"PARALLEL","children":[]}]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("gh1155_complexSmokes.jenkinsfile", () => {
      const raw =
        '[{"name":"Non-Parallel Stage","state":"success","id":"6","type":"STAGE","children":[]},{"name":"Parallel Stage","state":"success","id":"11","type":"STAGE","children":[{"name":"Branch A","state":"success","id":"17","type":"PARALLEL","children":[]},{"name":"Skipped Branch B","state":"skipped","id":"18","type":"PARALLEL","children":[]},{"name":"Branch C","state":"success","id":"19","type":"PARALLEL","children":[{"name":"Nested 1 C","state":"success","id":"35","type":"STAGE","children":[]},{"name":"Nested 2 C","state":"success","id":"60","type":"STAGE","children":[]},{"name":"Skipped stage c nested 3","state":"skipped","id":"76","type":"STAGE","children":[]},{"name":"Skipped stage c nested 4","state":"skipped","id":"84","type":"STAGE","children":[]}]},{"name":"Branch D","state":"success","id":"20","type":"PARALLEL","children":[{"name":"Skipped stage d nested 1","state":"skipped","id":"37","type":"STAGE","children":[]},{"name":"Nested 2 D","state":"success","id":"55","type":"STAGE","children":[]}]},{"name":"Branch E","state":"success","id":"21","type":"PARALLEL","children":[{"name":"Skipped stage e nested 1","state":"skipped","id":"39","type":"STAGE","children":[]},{"name":"Nested 2 E","state":"success","id":"57","type":"STAGE","children":[]},{"name":"Nested 3 E","state":"success","id":"71","type":"STAGE","children":[]},{"name":"Nested 4 E","state":"success","id":"86","type":"STAGE","children":[]}]}]},{"name":"Skipped stage 1","state":"skipped","id":"103","type":"STAGE","children":[]},{"name":"Skipped stage 2","state":"skipped","id":"118","type":"STAGE","children":[]},{"name":"Parallel Stage 2","state":"success","id":"133","type":"STAGE","children":[{"name":"Branch A","state":"skipped","id":"137","type":"PARALLEL","children":[]},{"name":"Branch B","state":"success","id":"138","type":"PARALLEL","children":[]},{"name":"Branch C","state":"success","id":"139","type":"PARALLEL","children":[{"name":"Nested 1","state":"success","id":"149","type":"STAGE","children":[]},{"name":"Nested 2","state":"success","id":"160","type":"STAGE","children":[]}]}]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("gh1155_nestedParallel.jenkinsfile", () => {
      const raw =
        '[{"name":"Top level","state":"success","id":"4","type":"STAGE","children":[{"name":"BranchA","state":"success","id":"7","type":"PARALLEL","children":[{"name":"Branch A","state":"success","id":"10","type":"STAGE","children":[{"name":"A-1","state":"success","id":"16","type":"PARALLEL","children":[{"name":"A-1-1","state":"success","id":"33","type":"PARALLEL","children":[]},{"name":"A-1-2","state":"success","id":"34","type":"PARALLEL","children":[]}]},{"name":"A-2","state":"success","id":"17","type":"PARALLEL","children":[]}]}]},{"name":"BranchB","state":"success","id":"8","type":"PARALLEL","children":[{"name":"Branch B","state":"success","id":"12","type":"STAGE","children":[{"name":"B-1","state":"success","id":"21","type":"PARALLEL","children":[{"name":"B-1-1","state":"success","id":"28","type":"STAGE","children":[]},{"name":"B-1-2","state":"success","id":"55","type":"STAGE","children":[{"name":"B-1-2-1","state":"success","id":"60","type":"PARALLEL","children":[]},{"name":"B-1-2-2","state":"success","id":"61","type":"PARALLEL","children":[]}]}]},{"name":"B-2","state":"success","id":"22","type":"PARALLEL","children":[]}]}]}]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("gh1155_smokeTest.jenkinsfile", () => {
      const raw =
        '[{"name":"Parallel","state":"unstable","id":"5","type":"PARALLEL_BLOCK","children":[{"name":"A","state":"success","id":"8","type":"PARALLEL","children":[{"name":"Checkout","state":"success","id":"12","type":"STAGE","children":[]},{"name":"Test","state":"success","id":"26","type":"STAGE","children":[{"name":"A1","state":"success","id":"35","type":"PARALLEL","children":[]},{"name":"A2","state":"success","id":"36","type":"PARALLEL","children":[]},{"name":"A3","state":"success","id":"37","type":"PARALLEL","children":[]}]},{"name":"Test 2","state":"success","id":"67","type":"STAGE","children":[{"name":"A1","state":"success","id":"72","type":"PARALLEL","children":[]},{"name":"A2","state":"success","id":"73","type":"PARALLEL","children":[]}]},{"name":"Coverage","state":"success","id":"99","type":"STAGE","children":[]}]},{"name":"B","state":"unstable","id":"9","type":"PARALLEL","children":[{"name":"Checkout","state":"success","id":"14","type":"STAGE","children":[]},{"name":"Build","state":"success","id":"28","type":"STAGE","children":[]},{"name":"Parallel","state":"unstable","id":"49","type":"PARALLEL_BLOCK","children":[{"name":"B1","state":"success","id":"51","type":"PARALLEL","children":[]},{"name":"B2","state":"unstable","id":"52","type":"PARALLEL","children":[]}]},{"name":"Archive","state":"success","id":"85","type":"STAGE","children":[]}]},{"name":"C","state":"success","id":"10","type":"PARALLEL","children":[{"name":"Stage - 1","state":"success","id":"16","type":"STAGE","children":[]},{"name":"Stage - 2","state":"success","id":"31","type":"STAGE","children":[]},{"name":"Stage - 3","state":"success","id":"57","type":"STAGE","children":[]},{"name":"Stage - 4","state":"success","id":"76","type":"STAGE","children":[]},{"name":"Stage - 5","state":"success","id":"92","type":"STAGE","children":[]},{"name":"Stage - 6","state":"success","id":"104","type":"STAGE","children":[]},{"name":"Stage - 7","state":"success","id":"111","type":"STAGE","children":[]}]}]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("gh1286_wrapped_1st_skipped.jenkinsfile", () => {
      const raw =
        '[{"name":"Wrapper","state":"success","id":"4","type":"STAGE","children":[{"name":"Skipped 1","state":"skipped","id":"6","type":"STAGE","children":[]},{"name":"Not skipped","state":"success","id":"10","type":"STAGE","children":[]}]},{"name":"Next","state":"success","id":"17","type":"STAGE","children":[]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("gh1286_wrapped_2nd_skipped.jenkinsfile", () => {
      const raw =
        '[{"name":"Wrapper","state":"success","id":"4","type":"STAGE","children":[{"name":"Not skipped","state":"success","id":"6","type":"STAGE","children":[]},{"name":"Skipped 1","state":"skipped","id":"11","type":"STAGE","children":[]}]},{"name":"Next","state":"success","id":"17","type":"STAGE","children":[]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("gh1286_wrapped_all_skipped.jenkinsfile", () => {
      const raw =
        '[{"name":"Wrapper","state":"success","id":"4","type":"STAGE","children":[{"name":"Skipped 1","state":"skipped","id":"6","type":"STAGE","children":[]},{"name":"Skipped 2","state":"skipped","id":"10","type":"STAGE","children":[]}]},{"name":"Next","state":"success","id":"16","type":"STAGE","children":[]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("gh1286_wrapped_two_parallel_last_all_skipped.jenkinsfile", () => {
      const raw =
        '[{"name":"Wrapper","state":"success","id":"4","type":"STAGE","children":[{"name":"one","state":"success","id":"6","type":"STAGE","children":[{"name":"nested 1","state":"success","id":"9","type":"PARALLEL","children":[]},{"name":"nested 2","state":"success","id":"10","type":"PARALLEL","children":[]}]},{"name":"two","state":"success","id":"17","type":"STAGE","children":[{"name":"Skipped 1","state":"skipped","id":"20","type":"PARALLEL","children":[]},{"name":"Skipped 2","state":"skipped","id":"21","type":"PARALLEL","children":[]}]}]},{"name":"Next","state":"success","id":"38","type":"STAGE","children":[]}]';

      it("should render layout", () => {
        shouldMatchSnapshot(raw, false);
      });
      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true);
      });
    });

    describe("top-level stages only", () => {
      const raw =
        '[{"name":"First","state":"success","id":"155","type":"STAGE","children":[]},{"name":"Parallel 1","state":"success","id":"187","type":"STAGE","children":[{"name":"Branch A","state":"success","id":"193","type":"PARALLEL","children":[]},{"name":"Branch B","state":"success","id":"194","type":"PARALLEL","children":[]}]},{"name":"Parallel 2","state":"success","id":"220","type":"STAGE","children":[{"name":"Branch A","state":"success","id":"222","type":"PARALLEL","children":[]},{"name":"Branch B","state":"success","id":"223","type":"PARALLEL","children":[]}]},{"name":"Parallel 3","state":"success","id":"252","type":"STAGE","children":[{"name":"Branch A","state":"success","id":"254","type":"PARALLEL","children":[]},{"name":"Branch B","state":"success","id":"255","type":"PARALLEL","children":[]}]},{"name":"Last","state":"success","id":"285","type":"STAGE","children":[]}]';
      const nested =
        '[{"name":"Outer","state":"unstable","id":"1","type":"STAGE","children":[{"name":"Inner A","state":"success","id":"2","type":"STAGE","children":[]},{"name":"Inner B","state":"unstable","id":"3","type":"STAGE","children":[{"name":"branch 1","state":"success","id":"4","type":"PARALLEL","children":[]},{"name":"branch 2","state":"unstable","id":"5","type":"PARALLEL","children":[]}]}]},{"name":"Parallel","state":"success","id":"6","type":"PARALLEL_BLOCK","children":[{"name":"branch 3","state":"success","id":"7","type":"PARALLEL","children":[]},{"name":"branch 4","state":"success","id":"8","type":"PARALLEL","children":[{"name":"Nested","state":"success","id":"9","type":"STAGE","children":[]}]}]}]';

      it("should render collapsed layout", () => {
        shouldMatchSnapshot(raw, true, true);
      });
      it("should show nested stages and parallel branches by default", () => {
        expect(collapsedNodeNames(raw, false)).toEqual([
          "Start",
          "First",
          "Branch A",
          "Branch B",
          "Branch A",
          "Branch B",
          "Branch A",
          "Branch B",
          "Last",
          "End",
        ]);
      });
      it("should show the top-level stage instead of its parallel branches", () => {
        expect(collapsedNodeNames(raw, true)).toEqual([
          "Start",
          "First",
          "Parallel 1",
          "Parallel 2",
          "Parallel 3",
          "Last",
          "End",
        ]);
      });
      it("should not show nested stages or branches of a top-level parallel block", () => {
        expect(collapsedNodeNames(nested, true)).toEqual([
          "Start",
          "Outer",
          "Parallel",
          "End",
        ]);
      });
      it("should keep the status of the top-level stage", () => {
        const outer = collapsedNodes(nested, true).find(
          (node) => node.name === "Outer",
        );
        expect(outer?.stage.state).toBe("unstable");
      });
      it("should drop nested stages so no collapse badge is shown", () => {
        const stages = collapseSelectiveStages(
          JSON.parse(nested) as StageInfo[],
          new Set(["6" as unknown as number]),
        );
        const graph = nestedGraphLayout(
          "job/name/1/",
          stages,
          defaultLayout,
          true,
          defaultMessages(DEFAULT_LOCALE),
          false,
          true,
          DEFAULT_MAX_COLUMNS_WHEN_COLLAPSED,
          true,
        );
        for (const node of graph.nodes) {
          if (node.type !== "stage") continue;
          expect(node.stage.children).toEqual([]);
          expect(node.stage.collapsedChildCount).toBeUndefined();
        }
        // The input stages are left untouched.
        expect(stages[0].children).toHaveLength(2);
        expect(stages[1].collapsedChildCount).toBe(2);
      });
    });

    describe("selective collapse", () => {
      const raw =
        '[{"name":"Non-Parallel Stage","state":"success","id":"6","type":"STAGE","children":[]},{"name":"Parallel Stage","state":"success","id":"12","type":"STAGE","children":[{"name":"Branch A","state":"success","id":"16","type":"PARALLEL","children":[]},{"name":"Branch B","state":"success","id":"17","type":"PARALLEL","children":[]},{"name":"Branch C","state":"success","id":"18","type":"PARALLEL","children":[{"name":"Nested 1","state":"success","id":"26","type":"STAGE","children":[]},{"name":"Nested 2","state":"success","id":"42","type":"STAGE","children":[]}]}]},{"name":"Skipped stage","state":"skipped","id":"54","type":"STAGE","children":[]}]';

      it("should render layout with one branch collapsed", () => {
        // IDs are strings at runtime from JSON.parse, matching the actual API data shape
        shouldMatchSelectiveSnapshot(raw, new Set(["18" as unknown as number]));
      });

      it("should render layout with top-level stage collapsed", () => {
        shouldMatchSelectiveSnapshot(raw, new Set(["12" as unknown as number]));
      });
    });
  });
});

describe("selectCollapsedStages", () => {
  let nextId = 1;
  function stage(
    name: string,
    children: StageInfo[] = [],
    type: StageType = "STAGE",
    state: Result = Result.success,
  ): StageInfo {
    return { name, id: nextId++, type, state, children } as StageInfo;
  }
  function parallel(name: string, children: StageInfo[] = []): StageInfo {
    return stage(name, children, "PARALLEL");
  }
  function names(stages: StageInfo[]): string[] {
    return stages.map((s) => s.name);
  }

  // Shaped after the example in the issue: two parallel stages whose
  // branches hold further nested stages.
  function issueExample(): StageInfo[] {
    return [
      stage("Bootstrap"),
      stage("Pre-Build", [
        parallel("Add M."),
        parallel("GChecks"),
        parallel("RChecks"),
      ]),
      stage("X"),
      stage("Build", [
        parallel("MSVC", [stage("Compile"), stage("Test")]),
        parallel("GCC", [stage("Compile"), stage("Test")]),
        parallel("Clang", [stage("Compile"), stage("Test")]),
      ]),
      stage("Verify"),
    ];
  }

  it("expands everything when it fits", () => {
    expect(names(selectCollapsedStages(issueExample(), 20).visible)).toEqual([
      "Bootstrap",
      "Add M.",
      "GChecks",
      "RChecks",
      "X",
      "MSVC",
      "Compile",
      "Test",
      "GCC",
      "Compile",
      "Test",
      "Clang",
      "Compile",
      "Test",
      "Verify",
    ]);
  });

  it("shows only top-level stages when nothing else fits", () => {
    const result = selectCollapsedStages(issueExample(), 6).visible;
    expect(names(result)).toEqual([
      "Bootstrap",
      "Pre-Build",
      "X",
      "Build",
      "Verify",
    ]);
    expect(result[1].collapsedChildCount).toBe(3);
    expect(result[3].collapsedChildCount).toBe(6);
  });

  it("overflows top-level stages that do not fit", () => {
    const { visible, overflow } = selectCollapsedStages(issueExample(), 3);
    expect(names(visible)).toEqual(["Bootstrap", "Pre-Build"]);
    expect(names(overflow)).toEqual([
      "Pre-Build / Add M.",
      "Pre-Build / GChecks",
      "Pre-Build / RChecks",
      "X",
      "Build / MSVC",
      "Build / MSVC / Compile",
      "Build / MSVC / Test",
      "Build / GCC",
      "Build / GCC / Compile",
      "Build / GCC / Test",
      "Build / Clang",
      "Build / Clang / Compile",
      "Build / Clang / Test",
      "Verify",
    ]);
  });

  it("overflows the nested stages of visible collapsed stages", () => {
    const { visible, overflow } = selectCollapsedStages(issueExample(), 10);
    expect(names(visible)).toContain("Verify");
    expect(names(overflow)).toEqual([
      "Build / MSVC / Compile",
      "Build / MSVC / Test",
      "Build / GCC / Compile",
      "Build / GCC / Test",
      "Build / Clang / Compile",
      "Build / Clang / Test",
    ]);
  });

  it("reserves a column for the counter node only when stages are left out", () => {
    const all = selectCollapsedStages(issueExample(), 15);
    expect(all.visible).toHaveLength(15);
    expect(all.overflow).toEqual([]);

    const some = selectCollapsedStages(issueExample(), 14);
    expect(some.visible).toHaveLength(13);
    expect(some.overflow).toHaveLength(2);
  });

  it("expands a whole level before going deeper", () => {
    // Expanding both parallel stages needs 9 columns; each branch of
    // "Build" would need 2 more.
    expect(names(selectCollapsedStages(issueExample(), 10).visible)).toEqual([
      "Bootstrap",
      "Add M.",
      "GChecks",
      "RChecks",
      "X",
      "MSVC",
      "GCC",
      "Clang",
      "Verify",
    ]);
  });

  it("expands as many stages of a level as fit, in stage order", () => {
    expect(names(selectCollapsedStages(issueExample(), 14).visible)).toEqual([
      "Bootstrap",
      "Add M.",
      "GChecks",
      "RChecks",
      "X",
      "MSVC",
      "Compile",
      "Test",
      "GCC",
      "Compile",
      "Test",
      "Clang",
      "Verify",
    ]);
  });

  it("stops before the next level when a stage does not fit", () => {
    // "Pre-Build" fits (7 columns) but "Build" does not (9 columns), so the
    // next level must not be expanded either.
    expect(names(selectCollapsedStages(issueExample(), 9).visible)).toEqual([
      "Bootstrap",
      "Add M.",
      "GChecks",
      "RChecks",
      "X",
      "Build",
      "Verify",
    ]);
  });

  it("does not expand the next level when a stage was left collapsed", () => {
    const stages = [
      stage("A", [stage("A1", [stage("A1a"), stage("A1b")])]),
      stage("B", [stage("B1"), stage("B2"), stage("B3"), stage("B4")]),
    ];
    // "A" fits (3 columns) but "B" does not (7 columns), so "A1" stays
    // collapsed even though it would fit on its own.
    expect(names(selectCollapsedStages(stages, 6).visible)).toEqual([
      "A",
      "A1",
      "B",
    ]);
  });

  it("keeps the branch name when a branch wraps further parallel branches", () => {
    const platform = (name: string) =>
      parallel(name, [parallel("Smoke"), parallel("Integration")]);
    const stages = [stage("Test", [platform("Windows"), platform("Linux")])];
    expect(names(selectCollapsedStages(stages, 6).visible)).toEqual([
      "Windows",
      "Smoke",
      "Integration",
      "Linux",
      "Smoke",
      "Integration",
    ]);
  });

  it("shows a collapsed parallel block inside a branch", () => {
    const stages = [
      stage(
        "Parallel",
        [
          parallel("B", [
            stage("Build"),
            stage(
              "Parallel",
              [parallel("B1"), parallel("B2")],
              "PARALLEL_BLOCK",
            ),
            stage("Archive"),
          ]),
          parallel("C", [stage("C1"), stage("C2"), stage("C3")]),
        ],
        "PARALLEL_BLOCK",
      ),
    ];
    const { visible, overflow } = selectCollapsedStages(stages, 7);
    expect(names(visible)).toEqual(["B", "Build", "Parallel", "Archive", "C"]);
    expect(names(overflow)).toEqual([
      "B / B1",
      "B / B2",
      "C / C1",
      "C / C2",
      "C / C3",
    ]);
  });

  it("keeps sequential parent stages next to their children", () => {
    const stages = [
      stage("Outer", [stage("Inner 1"), stage("Inner 2")]),
      stage("Last"),
    ];
    expect(names(selectCollapsedStages(stages, 4).visible)).toEqual([
      "Outer",
      "Inner 1",
      "Inner 2",
      "Last",
    ]);
    expect(names(selectCollapsedStages(stages, 3).visible)).toEqual([
      "Outer",
      "Last",
    ]);
  });

  it("aggregates the state of collapsed children", () => {
    const stages = [
      stage("Build", [
        parallel("Linux"),
        stage("Windows", [], "PARALLEL", Result.failure),
        parallel("macOS"),
      ]),
    ];
    const result = selectCollapsedStages(stages, 2).visible;
    expect(names(result)).toEqual(["Build"]);
    expect(result[0].state).toBe(Result.failure);
  });
});

/**
 * Lean view on GraphNode to make test snapshots easier to read.
 */
function leanEdge(full: ConnectionEdge): ConnectionEdge {
  const lean: ConnectionEdge = {
    x: full.x,
    y: full.y,
    key: full.key,
  };
  // Cherry-pick truthy fields that are relevant for connections.
  if (full.firstChildIsSkipped) lean.firstChildIsSkipped = true;
  if (full.isHidden) lean.isHidden = true;
  if (full.isPlaceholder) lean.isPlaceholder = true;
  if (full.isSkipped) lean.isSkipped = true;
  return lean;
}

/**
 * Trim verbose fields on GraphNode to make test snapshots easier to read.
 */
function trimGraphNode(node: GraphNode) {
  if ("stage" in node && node.stage) {
    // Hide verbose input data.
    node.stage.children = [];
  }
  removeFalseOptionalGraphNodeFlags(node);
}

/**
 * Lean stage view on NodeLabelInfo to make test snapshots easier to read.
 */
function trimNodeInfoOnLabel(label: NodeLabelInfo) {
  // Hide NodeInfo fields that are not relevant for labels.
  label.node = { isPlaceholder: label.node.isPlaceholder } as NodeInfo;
}

function shouldMatchSnapshot(
  raw: string,
  collapsed: boolean,
  topLevelStagesOnly: boolean = false,
) {
  const stages = JSON.parse(raw) as StageInfo[];
  const graph = nestedGraphLayout(
    "job/name/1/",
    stages,
    defaultLayout,
    collapsed,
    defaultMessages(DEFAULT_LOCALE),
    !collapsed,
    collapsed,
    DEFAULT_MAX_COLUMNS_WHEN_COLLAPSED,
    topLevelStagesOnly,
  );
  trimGraph(graph);
  expect(graph).toMatchSnapshot();
}

function collapsedNodeNames(
  raw: string,
  topLevelStagesOnly: boolean,
): string[] {
  return collapsedNodes(raw, topLevelStagesOnly, true).map((node) => node.name);
}

function collapsedNodes(
  raw: string,
  topLevelStagesOnly: boolean,
  includePlaceholders: boolean = false,
): StageNodeInfo[] {
  const graph = nestedGraphLayout(
    "job/name/1/",
    JSON.parse(raw) as StageInfo[],
    defaultLayout,
    true,
    defaultMessages(DEFAULT_LOCALE),
    false,
    true,
    DEFAULT_MAX_COLUMNS_WHEN_COLLAPSED,
    topLevelStagesOnly,
  );
  return graph.nodes.filter(
    (node) => includePlaceholders || node.type === "stage",
  ) as StageNodeInfo[];
}

function shouldMatchSelectiveSnapshot(raw: string, collapsedIds: Set<number>) {
  const stages = collapseSelectiveStages(
    JSON.parse(raw) as StageInfo[],
    collapsedIds,
  );
  const graph = nestedGraphLayout(
    "job/name/1/",
    stages,
    defaultLayout,
    false,
    defaultMessages(DEFAULT_LOCALE),
    true,
    false,
  );
  trimGraph(graph);
  expect(graph).toMatchSnapshot();
}

function trimGraph(graph: ReturnType<typeof nestedGraphLayout>) {
  for (const labels of [
    graph.smallLabels,
    graph.bigLabels,
    graph.branchLabels,
    graph.timings,
  ]) {
    for (const label of labels) {
      trimNodeInfoOnLabel(label);
    }
  }
  for (const c of graph.connections) {
    c.sourceNodes = c.sourceNodes.map(leanEdge);
    c.destinationNodes = c.destinationNodes.map(leanEdge);
    c.skippedNodes = c.skippedNodes.map(leanEdge);
  }
  for (const node of graph.allNodes) {
    trimGraphNode(node);
  }
}
