/** * @vitest-environment jsdom */

import { act, renderHook, waitFor } from "@testing-library/react";
import { Mock, vi } from "vitest";

import useRunPoller from "../../../../common/tree-api.ts";
import * as model from "../PipelineConsoleModel.tsx";
import {
  ConsoleLogData,
  StepLogBufferInfo,
  TAIL_CONSOLE_LOG,
} from "../PipelineConsoleModel.tsx";
import { useStepsPoller } from "./use-steps-poller.ts";

const mockSteps = [
  {
    id: "step-1",
    title: "Step 1",
    stageId: "stage-1",
    state: "success",
  },
  {
    id: "step-2",
    title: "Step 2",
    stageId: "stage-2",
    state: "running",
  },
];

const mockStages = [
  { id: "stage-1", name: "Stage 1", children: [] },
  { id: "stage-2", name: "Stage 2", children: [] },
];

vi.mock("../../../../common/tree-api.ts", () => ({
  __esModule: true,
  default: vi.fn(() => ({ run: { stages: mockStages, complete: false } })),
}));

vi.mock("../PipelineConsoleModel.tsx", async () => ({
  ...(await vi.importActual("../PipelineConsoleModel.tsx")),
  getRunSteps: vi.fn(),
  getConsoleTextOffset: vi.fn(),
  getExceptionText: vi.fn().mockResolvedValue(["Error message"]),
  POLL_INTERVAL: 50,
}));

beforeEach(() => {
  (model.getRunSteps as Mock).mockResolvedValue({ steps: mockSteps });
  (model.getConsoleTextOffset as Mock).mockResolvedValue({
    consoleAnnotator: "",
    text: "log line\n",
    startByte: 0,
    endByte: 100,
  });
  window.history.pushState({}, "", "/");
});

afterEach(() => {
  vi.clearAllMocks();
});

it("selects default step if URL param is missing", async () => {
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await waitFor(() => expect(result.current.expandedSteps).toContain("step-2"));

  const { openStage, expandedSteps } = result.current;

  expect(openStage?.id).toBe("stage-2");
  expect(expandedSteps).to.deep.equal(["step-2"]);

  unmount();
});

describe("when the run has failed", () => {
  const failedSteps = [
    { id: "step-1", title: "Step 1", stageId: "stage-1", state: "failure" },
    { id: "step-2", title: "Step 2", stageId: "stage-2", state: "success" },
  ];

  beforeEach(() => {
    (model.getRunSteps as Mock).mockResolvedValue({
      steps: failedSteps,
      runIsComplete: true,
    });
  });

  it("expands the failed step by default", async () => {
    const { result, unmount } = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );

    await waitFor(() =>
      expect(result.current.expandedSteps).to.deep.equal(["step-1"]),
    );
    expect(result.current.openStage?.id).toBe("stage-1");

    unmount();
  });

  it.each(["failure", "unstable", "aborted"])(
    "opens the %s stage without expanding the step when opted out",
    async (state) => {
      (model.getRunSteps as Mock).mockResolvedValue({
        steps: [{ ...failedSteps[0], state }, failedSteps[1]],
        runIsComplete: true,
      });
      const { result, unmount } = renderHook(() =>
        useStepsPoller({
          currentRunPath: "/run/1",
          currentRunStartTime: 1337,
          expandFailedSteps: false,
        }),
      );

      await waitFor(() => expect(result.current.openStage?.id).toBe("stage-1"));
      await waitFor(() => expect(model.getRunSteps).toHaveBeenCalled());
      expect(result.current.expandedSteps).to.deep.equal([]);

      unmount();
    },
  );

  it("opens a failed stage from a link without expanding its step when opted out", async () => {
    // The steps arrive before the stages, so the link is matched against the steps.
    (useRunPoller as Mock).mockImplementation(() => ({
      run: { stages: [], complete: false },
    }));
    window.history.pushState({}, "", "/?selected-node=stage-1");
    try {
      const { result, unmount } = renderHook(() =>
        useStepsPoller({
          currentRunPath: "/run/1",
          currentRunStartTime: 1337,
          expandFailedSteps: false,
        }),
      );

      // Following a link stops tailing.
      await waitFor(() => expect(result.current.tailLogs).toBe(false));
      expect(result.current.openStageSteps.map((s) => s.id)).to.deep.equal([
        "step-1",
      ]);
      expect(result.current.expandedSteps).to.deep.equal([]);

      unmount();
    } finally {
      (useRunPoller as Mock).mockImplementation(() => ({
        run: { stages: mockStages, complete: false },
      }));
    }
  });

  it("collapses a failed step opened from a link when opted out later", async () => {
    // The steps arrive before the stages, so the link is matched against the steps.
    (useRunPoller as Mock).mockImplementation(() => ({
      run: { stages: [], complete: false },
    }));
    window.history.pushState({}, "", "/?selected-node=stage-1");
    try {
      const { result, rerender, unmount } = renderHook(
        ({ expandFailedSteps }) =>
          useStepsPoller({
            currentRunPath: "/run/1",
            currentRunStartTime: 1337,
            expandFailedSteps,
          }),
        { initialProps: { expandFailedSteps: true } },
      );

      await waitFor(() => expect(result.current.tailLogs).toBe(false));
      await waitFor(() =>
        expect(result.current.expandedSteps).to.deep.equal(["step-1"]),
      );

      rerender({ expandFailedSteps: false });

      await waitFor(() =>
        expect(result.current.expandedSteps).to.deep.equal([]),
      );

      unmount();
    } finally {
      (useRunPoller as Mock).mockImplementation(() => ({
        run: { stages: mockStages, complete: false },
      }));
    }
  });

  it("collapses the automatically expanded step when opted out later", async () => {
    const { result, rerender, unmount } = renderHook(
      ({ expandFailedSteps }) =>
        useStepsPoller({
          currentRunPath: "/run/1",
          currentRunStartTime: 1337,
          expandFailedSteps,
        }),
      { initialProps: { expandFailedSteps: true } },
    );

    await waitFor(() =>
      expect(result.current.expandedSteps).to.deep.equal(["step-1"]),
    );
    act(() => result.current.onStepToggle("step-2"));
    expect(result.current.expandedSteps).to.deep.equal(["step-1", "step-2"]);

    rerender({ expandFailedSteps: false });

    await waitFor(() =>
      expect(result.current.expandedSteps).to.deep.equal(["step-2"]),
    );

    unmount();
  });

  it("keeps the default step collapsed after collapse all", async () => {
    const { result, unmount } = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );

    await waitFor(() =>
      expect(result.current.expandedSteps).to.deep.equal(["step-1"]),
    );
    act(() =>
      result.current.collapseAllForStage(result.current.openStageSteps),
    );

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(result.current.expandedSteps).to.deep.equal([]);

    unmount();
  });

  it("keeps a failed step the user expanded when opted out later", async () => {
    const { result, rerender, unmount } = renderHook(
      ({ expandFailedSteps }) =>
        useStepsPoller({
          currentRunPath: "/run/1",
          currentRunStartTime: 1337,
          expandFailedSteps,
        }),
      { initialProps: { expandFailedSteps: true } },
    );

    await waitFor(() =>
      expect(result.current.expandedSteps).to.deep.equal(["step-1"]),
    );
    // Collapse and expand it again by hand.
    act(() => result.current.onStepToggle("step-1"));
    act(() => result.current.onStepToggle("step-1"));

    rerender({ expandFailedSteps: false });

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(result.current.expandedSteps).to.deep.equal(["step-1"]);

    unmount();
  });

  it("keeps a failed step opened with expand all when opted out later", async () => {
    const { result, rerender, unmount } = renderHook(
      ({ expandFailedSteps }) =>
        useStepsPoller({
          currentRunPath: "/run/1",
          currentRunStartTime: 1337,
          expandFailedSteps,
        }),
      { initialProps: { expandFailedSteps: true } },
    );

    await waitFor(() =>
      expect(result.current.expandedSteps).to.deep.equal(["step-1"]),
    );
    act(() => result.current.expandAllForStage(result.current.openStageSteps));

    rerender({ expandFailedSteps: false });

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(result.current.expandedSteps).to.deep.equal(["step-1"]);

    unmount();
  });
});

it("still expands the running step when failed steps are not expanded", async () => {
  const { result, unmount } = renderHook(() =>
    useStepsPoller({
      currentRunPath: "/run/1",
      currentRunStartTime: 1337,
      expandFailedSteps: false,
    }),
  );

  await waitFor(() =>
    expect(result.current.expandedSteps).to.deep.equal(["step-2"]),
  );
  expect(result.current.openStage?.id).toBe("stage-2");

  unmount();
});

it("selects a stage when the user scrolls before the first steps arrive", async () => {
  let resolveSteps: (value: { steps: typeof mockSteps }) => void = () => {};
  (model.getRunSteps as Mock).mockReturnValueOnce(
    new Promise((resolve) => {
      resolveSteps = resolve;
    }),
  );

  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  // Let the stage-switch scroll guard expire, then scroll as a user would.
  await new Promise((resolve) => setTimeout(resolve, 150));
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
  await waitFor(() => expect(result.current.tailLogs).toBe(false));

  await act(async () => resolveSteps({ steps: mockSteps }));

  await waitFor(() => expect(result.current.openStage?.id).toBe("stage-2"));

  unmount();
});

it("handles empty console log", async () => {
  (model.getConsoleTextOffset as Mock).mockResolvedValue({
    consoleAnnotator: "",
    text: "",
    startByte: 0,
    endByte: 0,
  });
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await act(() => result.current.fetchLogText("step-2", TAIL_CONSOLE_LOG));
  await waitFor(() =>
    expectSameStepBuffer(result.current.stepBuffers.get("step-2"), {
      startByte: 0,
      endByte: 0,
      lines: [],
      consoleAnnotator: "",
      stopTailing: true,
    }),
  );

  unmount();
});

it("asks for earlier log text to start at a line break", async () => {
  (model.getConsoleTextOffset as Mock).mockResolvedValueOnce({
    consoleAnnotator: "",
    text: "tail line\n",
    startByte: 3000,
    endByte: 4000,
  });
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await act(() => result.current.fetchLogText("step-2", TAIL_CONSOLE_LOG));
  expect(model.getConsoleTextOffset).toHaveBeenLastCalledWith(
    "/run/1",
    "step-2",
    TAIL_CONSOLE_LOG,
    "",
    undefined,
  );

  await act(() => result.current.fetchLogText("step-2", 2000));
  expect(model.getConsoleTextOffset).toHaveBeenLastCalledWith(
    "/run/1",
    "step-2",
    2000,
    "",
    3000,
  );

  unmount();
});

it("handles empty console log lines before and after text", async () => {
  (model.getConsoleTextOffset as Mock).mockResolvedValue({
    consoleAnnotator: "",
    text: "\nHello\n\n",
    startByte: 0,
    endByte: 0,
  });
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await act(() => result.current.fetchLogText("step-2", TAIL_CONSOLE_LOG));
  await waitFor(() =>
    expect(result.current.stepBuffers.get("step-2")?.lines).to.deep.equal([
      "",
      "Hello",
      "",
    ]),
  );

  unmount();
});

it("appends the exception message", async () => {
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await act(() => result.current.fetchLogText("step-2", TAIL_CONSOLE_LOG));
  await waitFor(() =>
    expect(result.current.stepBuffers.get("step-2")?.lines).to.deep.equal([
      "log line",
    ]),
  );
  await act(() => result.current.fetchExceptionText("step-2"));

  await waitFor(() =>
    expect(result.current.stepBuffers.get("step-2")?.lines).to.deep.equal([
      "log line",
      "Error message",
    ]),
  );

  unmount();
});

it("handles empty console log and exception message", async () => {
  (model.getConsoleTextOffset as Mock).mockResolvedValue({
    consoleAnnotator: "",
    text: "",
    startByte: 0,
    endByte: 0,
  });
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await act(() => result.current.fetchLogText("step-2", TAIL_CONSOLE_LOG));
  await waitFor(() =>
    expect(result.current.stepBuffers.get("step-2")?.lines).to.deep.equal([]),
  );
  await act(() => result.current.fetchExceptionText("step-2"));

  // Deduplicated fetch
  await act(() => result.current.fetchExceptionText("step-2"));
  expect(model.getExceptionText as Mock).toHaveBeenCalledOnce();

  await waitFor(() =>
    expect(result.current.stepBuffers.get("step-2")?.lines).to.deep.equal([
      "Error message",
    ]),
  );

  unmount();
});

it("selects the step from URL on initial load", async () => {
  window.history.pushState({}, "", "/?selected-node=step-1&start-byte=0");
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await waitFor(() => expect(result.current.expandedSteps).toContain("step-1"));

  const { openStage, expandedSteps } = result.current;

  expect(openStage?.id).toBe("stage-1");
  expect(expandedSteps).toContain("step-1");

  unmount();
});

it("skips logs from URL on initial load", async () => {
  window.history.pushState({}, "", "/?selected-node=step-1&start-byte=42");
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await waitFor(() => expect(result.current.expandedSteps).toContain("step-1"));

  const { openStage, expandedSteps, stepBuffers } = result.current;

  expect(openStage?.id).toBe("stage-1");
  expect(expandedSteps).toContain("step-1");
  expectSameStepBuffer(stepBuffers.get("step-1"), {
    endByte: 42,
    startByte: 42,
    lines: [],
  });

  unmount();
});

it("selected steps can be collapsed and remain collapsed", async () => {
  window.history.pushState({}, "", "/?selected-node=step-1&start-byte=0");

  let currentSteps = [
    { id: "step-1", title: "Step 1", stageId: "stage-1", state: "running" },
    { id: "step-2", title: "Step 2", stageId: "stage-1", state: "queued" },
  ];
  (model.getRunSteps as Mock).mockResolvedValue({ steps: currentSteps });

  const props = { currentRunPath: "/run/1", currentRunStartTime: 1337 };
  const { result, unmount } = renderHook(() => useStepsPoller(props));
  await waitFor(() => expect(result.current.expandedSteps).toContain("step-1"));

  expect(result.current.expandedSteps).toContain("step-1");
  act(() => result.current.onStepToggle("step-1"));
  expect(result.current.expandedSteps).not.toContain("step-1");

  // Simulate step-1 finishing and step-2 becoming active
  currentSteps = [
    { id: "step-1", title: "Step 1", stageId: "stage-1", state: "success" },
    { id: "step-2", title: "Step 2", stageId: "stage-1", state: "running" },
  ];
  (model.getRunSteps as Mock).mockResolvedValue({ steps: currentSteps });

  await waitFor(() =>
    expect(result.current.openStageSteps).to.deep.equal(currentSteps),
  );
  expect(result.current.expandedSteps).not.toContain("step-1");

  unmount();
});

it("switches to next stage when current one finishes", async () => {
  let currentSteps = [
    { id: "s1", title: "Step 1", stageId: "stage-1", state: "running" },
    { id: "s2", title: "Step 2", stageId: "stage-2", state: "queued" },
  ];

  (model.getRunSteps as Mock).mockImplementation(() =>
    Promise.resolve({ steps: currentSteps }),
  );

  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await waitFor(() => expect(result.current.openStage?.id).toBe("stage-1"));
  expect(result.current.expandedSteps).toContain("s1");

  // Simulate stage-1 finishing and stage-2 becoming active
  currentSteps = [
    { id: "s1", title: "Step 1", stageId: "stage-1", state: "success" },
    { id: "s2", title: "Step 2", stageId: "stage-2", state: "running" },
  ];
  (model.getRunSteps as Mock).mockResolvedValue({ steps: currentSteps });

  await waitFor(() => expect(result.current.openStage?.id).toBe("stage-2"));
  expect(result.current.expandedSteps).toContain("s2");

  unmount();
});

describe("the step opened for a finished run", () => {
  const poller = useRunPoller as Mock;
  const original = poller.getMockImplementation()!;

  afterEach(() => {
    poller.mockImplementation(original);
  });

  it.each([
    [["success", "unstable", "success"], 2],
    [["unstable", "success", "success"], 1],
    [["success", "unstable", "unstable"], 2],
    [["success", "unstable", "failure"], 3],
    [["success", "failure", "unstable"], 2],
    [["success", "unstable", "aborted"], 3],
    [["failure", "success", "failure"], 3],
    [["failure", "success", "success"], 1],
    [["failure", "aborted", "aborted"], 1],
    [["aborted", "failure", "aborted"], 2],
    [["success", "aborted", "aborted"], 2],
    [["success", "success"], 2],
  ])("for steps %j is step %i", async (states, expected) => {
    const stages = states.map((_, index) => ({
      id: `stage-${index + 1}`,
      name: `Stage ${index + 1}`,
      children: [],
    }));
    poller.mockImplementation(() => ({ run: { stages, complete: true } }));
    (model.getRunSteps as Mock).mockResolvedValue({
      runIsComplete: true,
      steps: states.map((state, index) => ({
        id: `${index + 1}`,
        title: `Step ${index + 1}`,
        stageId: `stage-${index + 1}`,
        state,
      })),
    });

    const { result, unmount } = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );

    await waitFor(() =>
      expect(result.current.openStage?.id).toBe(`stage-${expected}`),
    );
    expect(result.current.expandedSteps).to.deep.equal([`${expected}`]);

    unmount();
  });

  // In the order the backend sends them: by stage, then by id.
  const outerFailure = { id: "14", stageId: "4", state: "failure" };
  const innerFailure = { id: "9", stageId: "6", state: "failure" };

  it.each([
    ["the last to start without a known cause", undefined, "14"],
    ["the cause of the failure", "9", "9"],
    ["the last to start when the cause isn't a step", "3", "14"],
  ])("is %s", async (_, failedNodeId, expected) => {
    const stages = ["4", "6"].map((id) => ({ id, name: id, children: [] }));
    poller.mockImplementation(() => ({ run: { stages, complete: true } }));
    (model.getRunSteps as Mock).mockResolvedValue({
      runIsComplete: true,
      failedNodeId,
      steps: [outerFailure, innerFailure],
    });

    const { result, unmount } = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );

    await waitFor(() =>
      expect(result.current.expandedSteps).to.deep.equal([expected]),
    );

    unmount();
  });
});

describe("when the open stage disappears", () => {
  // A paused step outside every stage is held by a stage that goes away once the step resumes.
  const holderStage = { id: "holder", name: "System Generated", children: [] };
  const waitingSteps = [
    { id: "s1", title: "Step 1", stageId: "stage-1", state: "success" },
    { id: "lock", title: "Lock", stageId: "holder", state: "paused" },
  ];
  const resumedSteps = [
    { id: "s1", title: "Step 1", stageId: "stage-1", state: "success" },
    { id: "s2", title: "Step 2", stageId: "stage-2", state: "running" },
  ];
  let stages: { id: string; name: string; children: never[] }[];

  beforeEach(() => {
    stages = [mockStages[0], holderStage];
    (useRunPoller as Mock).mockImplementation(() => ({
      run: { stages, complete: false },
    }));
    (model.getRunSteps as Mock).mockResolvedValue({ steps: waitingSteps });
  });

  afterEach(() => {
    (useRunPoller as Mock).mockImplementation(() => ({
      run: { stages: mockStages, complete: false },
    }));
  });

  function resume() {
    stages = [mockStages[0], mockStages[1]];
    (model.getRunSteps as Mock).mockResolvedValue({ steps: resumedSteps });
  }

  it("opens the running stage after the user selected it", async () => {
    const { result, rerender, unmount } = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("holder"));
    act(() => result.current.handleStageSelect("holder"));

    resume();
    rerender();

    await waitFor(() => expect(result.current.openStage?.id).toBe("stage-2"));
    unmount();
  });

  it("opens a remaining stage after the user stopped tailing", async () => {
    const { result, rerender, unmount } = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("holder"));
    act(() => result.current.stopTailingLogs());

    resume();
    rerender();

    await waitFor(() => expect(result.current.openStage?.id).toBe("stage-2"));
    unmount();
  });

  it("doesn't reselect it from steps fetched before it went", async () => {
    const { result, rerender, unmount } = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("holder"));
    act(() => result.current.stopTailingLogs());
    act(() => result.current.handleStageSelect("holder"));

    // The graph drops the stage before the steps catch up.
    let resolveSteps: (value: {
      steps: typeof resumedSteps;
    }) => void = () => {};
    (model.getRunSteps as Mock).mockReturnValue(
      new Promise((resolve) => {
        resolveSteps = resolve;
      }),
    );
    stages = [mockStages[0], mockStages[1]];
    rerender();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(result.current.openStage?.id).not.toBe("holder");

    await act(async () => resolveSteps({ steps: resumedSteps }));
    (model.getRunSteps as Mock).mockResolvedValue({ steps: resumedSteps });

    await waitFor(() => expect(result.current.openStage).not.toBeNull());
    expect(result.current.openStage?.id).not.toBe("holder");
    unmount();
  });

  it("clears it from the URL", async () => {
    const { result, rerender, unmount } = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("holder"));
    // As clicking the stage in the graph does.
    window.history.replaceState({}, "", "?selected-node=holder");
    act(() => result.current.handleStageSelect("holder"));

    resume();
    rerender();

    await waitFor(() => expect(result.current.openStage?.id).toBe("stage-2"));
    expect(window.location.search).not.toContain("selected-node=holder");
    unmount();
  });
});

it("opens the default stage when the URL names a node that no longer exists", async () => {
  window.history.replaceState({}, "", "?selected-node=gone");
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await waitFor(() => expect(result.current.openStage?.id).toBe("stage-2"));
  expect(window.location.search).not.toContain("selected-node=gone");
  unmount();
});

it("expands and collapses step when toggled", async () => {
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await waitFor(() => expect(result.current.expandedSteps).toContain("step-2"));

  act(() => result.current.onStepToggle("step-2"));
  expect(result.current.expandedSteps).not.toContain("step-2");

  act(() => result.current.onStepToggle("step-2"));
  expect(result.current.expandedSteps).toContain("step-2");

  unmount();
});

it("expanded steps remain expanded", async () => {
  window.history.pushState({}, "", "/?selected-node=step-1&start-byte=0");

  let currentSteps = [
    { id: "step-1", title: "Step 1", stageId: "stage-1", state: "running" },
    { id: "step-2", title: "Step 2", stageId: "stage-1", state: "queued" },
  ];
  (model.getRunSteps as Mock).mockResolvedValue({ steps: currentSteps });

  const props = { currentRunPath: "/run/1", currentRunStartTime: 1337 };
  const { result, unmount } = renderHook(() => useStepsPoller(props));
  await waitFor(() => expect(result.current.expandedSteps).toContain("step-1"));

  expect(result.current.expandedSteps).toContain("step-1");
  act(() => result.current.onStepToggle("step-2"));
  expect(result.current.expandedSteps).toContain("step-1");
  expect(result.current.expandedSteps).toContain("step-2");

  // Simulate step-1 finishing and step-2 becoming active
  currentSteps = [
    { id: "step-1", title: "Step 1", stageId: "stage-1", state: "success" },
    { id: "step-2", title: "Step 2", stageId: "stage-1", state: "running" },
  ];
  (model.getRunSteps as Mock).mockResolvedValue({ steps: currentSteps });

  await waitFor(() =>
    expect(result.current.openStageSteps).to.deep.equal(currentSteps),
  );
  expect(result.current.expandedSteps).toContain("step-1");
  expect(result.current.expandedSteps).toContain("step-2");

  unmount();
});

describe("incremental log fetching", function () {
  const scenarios: Record<
    string,
    {
      clickMoreStartByte: number;
      fetchStartByte: number;
      fetchConsoleAnnotator: string;
      logData: ConsoleLogData;
      result: StepLogBufferInfo;
    }[]
  > = {
    "when starting from zero": [
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: TAIL_CONSOLE_LOG,
        fetchConsoleAnnotator: "",
        logData: {
          text: "0\n",
          startByte: 0,
          endByte: 2,
          nodeIsActive: true,
          consoleAnnotator: "0",
        },
        result: {
          startByte: 0,
          lines: ["0"],
          endByte: 2,
          consoleAnnotator: "0",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: 2,
        fetchConsoleAnnotator: "0",
        logData: {
          text: "1\n",
          startByte: 2,
          endByte: 4,
          nodeIsActive: true,
          consoleAnnotator: "1",
        },
        result: {
          startByte: 0,
          lines: ["0", "1"],
          endByte: 4,
          consoleAnnotator: "1",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: 4,
        fetchConsoleAnnotator: "1",
        logData: {
          text: "2\n3\n",
          startByte: 4,
          endByte: 8,
          nodeIsActive: true,
          consoleAnnotator: "3",
        },
        result: {
          startByte: 0,
          lines: ["0", "1", "2", "3"],
          endByte: 8,
          consoleAnnotator: "3",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: 8,
        fetchConsoleAnnotator: "3",
        // No new output: the server sends no annotator state.
        logData: {
          text: "",
          startByte: 8,
          endByte: 8,
          nodeIsActive: true,
        },
        result: {
          startByte: 0,
          lines: ["0", "1", "2", "3"],
          endByte: 8,
          consoleAnnotator: "3",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: 8,
        fetchConsoleAnnotator: "3",
        // Only an unterminated line so far: no text, so the annotator it carries is not taken.
        logData: {
          text: "",
          startByte: 8,
          endByte: 8,
          nodeIsActive: true,
          consoleAnnotator: "empty",
        },
        result: {
          startByte: 0,
          lines: ["0", "1", "2", "3"],
          endByte: 8,
          consoleAnnotator: "3",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: 8,
        fetchConsoleAnnotator: "3",
        logData: {
          text: "4\n",
          startByte: 8,
          endByte: 10,
          nodeIsActive: true,
          consoleAnnotator: "4",
        },
        result: {
          startByte: 0,
          lines: ["0", "1", "2", "3", "4"],
          endByte: 10,
          consoleAnnotator: "4",
          hasTrailingNewLine: true,
        },
      },
    ],
    "when gluing lines together": [
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: TAIL_CONSOLE_LOG,
        fetchConsoleAnnotator: "",
        logData: {
          text: "0\n1",
          startByte: 0,
          endByte: 3,
          nodeIsActive: true,
          consoleAnnotator: "1",
        },
        result: {
          startByte: 0,
          lines: ["0", "1"],
          endByte: 3,
          consoleAnnotator: "1",
          hasTrailingNewLine: false,
        },
      },
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: 3,
        fetchConsoleAnnotator: "1",
        logData: {
          text: "2\n3",
          startByte: 3,
          endByte: 6,
          nodeIsActive: true,
          consoleAnnotator: "3",
        },
        result: {
          startByte: 0,
          lines: ["0", "12", "3"],
          endByte: 6,
          consoleAnnotator: "3",
          hasTrailingNewLine: false,
        },
      },
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: 6,
        fetchConsoleAnnotator: "3",
        logData: {
          text: "\n4\n",
          startByte: 6,
          endByte: 9,
          nodeIsActive: true,
          consoleAnnotator: "4",
        },
        result: {
          startByte: 0,
          lines: ["0", "12", "3", "4"],
          endByte: 9,
          consoleAnnotator: "4",
          hasTrailingNewLine: true,
        },
      },
    ],
    "when skipping ahead": [
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: TAIL_CONSOLE_LOG,
        fetchConsoleAnnotator: "",
        logData: {
          text: "0\n",
          startByte: 1_000_000,
          endByte: 1_000_002,
          nodeIsActive: true,
          consoleAnnotator: "0",
        },
        result: {
          startByte: 1_000_000,
          lines: ["0"],
          endByte: 1_000_002,
          consoleAnnotator: "0",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: 1_000_002,
        fetchConsoleAnnotator: "0",
        logData: {
          text: "1\n",
          startByte: 1_000_002,
          endByte: 1_000_004,
          nodeIsActive: true,
          consoleAnnotator: "1",
        },
        result: {
          startByte: 1_000_000,
          lines: ["0", "1"],
          endByte: 1_000_004,
          consoleAnnotator: "1",
          hasTrailingNewLine: true,
        },
      },
    ],
    "when skipping ahead and clicking fetch more": [
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: TAIL_CONSOLE_LOG,
        fetchConsoleAnnotator: "",
        logData: {
          text: "0\n",
          startByte: 1_000_000,
          endByte: 1_000_002,
          nodeIsActive: true,
          consoleAnnotator: "0",
        },
        result: {
          startByte: 1_000_000,
          lines: ["0"],
          endByte: 1_000_002,
          consoleAnnotator: "0",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: 1_000_000 - model.LOG_FETCH_SIZE,
        fetchStartByte: 1_000_000 - model.LOG_FETCH_SIZE,
        fetchConsoleAnnotator: "",
        logData: {
          text: "xxx\n0\n",
          startByte: 1_000_000 - model.LOG_FETCH_SIZE,
          endByte: 1_000_002,
          nodeIsActive: true,
          consoleAnnotator: "x",
        },
        result: {
          startByte: 1_000_000 - model.LOG_FETCH_SIZE,
          lines: ["xxx", "0"],
          endByte: 1_000_002,
          consoleAnnotator: "x",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: 1_000_000 - model.LOG_FETCH_SIZE * 2,
        fetchStartByte: 1_000_000 - model.LOG_FETCH_SIZE * 2,
        fetchConsoleAnnotator: "",
        logData: {
          text: "yyy\nxxx\n0\n",
          startByte: 1_000_000 - model.LOG_FETCH_SIZE * 2,
          endByte: 1_000_002,
          nodeIsActive: true,
          consoleAnnotator: "y",
        },
        result: {
          startByte: 1_000_000 - model.LOG_FETCH_SIZE * 2,
          lines: ["yyy", "xxx", "0"],
          endByte: 1_000_002,
          consoleAnnotator: "y",
          hasTrailingNewLine: true,
        },
      },
    ],
    "when skipping ahead and clicking fetch more while polling": [
      {
        clickMoreStartByte: TAIL_CONSOLE_LOG,
        fetchStartByte: TAIL_CONSOLE_LOG,
        fetchConsoleAnnotator: "",
        logData: {
          text: "0\n",
          startByte: 1_000_000,
          endByte: 1_000_002,
          nodeIsActive: true,
          consoleAnnotator: "0",
        },
        result: {
          startByte: 1_000_000,
          lines: ["0"],
          endByte: 1_000_002,
          consoleAnnotator: "0",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: 1_000_000 - model.LOG_FETCH_SIZE,
        fetchStartByte: 1_000_000 - model.LOG_FETCH_SIZE,
        fetchConsoleAnnotator: "",
        logData: {
          text: "xxx\n0\n",
          startByte: 1_000_000 - model.LOG_FETCH_SIZE,
          endByte: 1_000_002,
          nodeIsActive: true,
          consoleAnnotator: "x",
        },
        result: {
          startByte: 1_000_000 - model.LOG_FETCH_SIZE,
          lines: ["xxx", "0"],
          endByte: 1_000_002,
          consoleAnnotator: "x",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: model.TAIL_CONSOLE_LOG,
        fetchStartByte: 1_000_002,
        fetchConsoleAnnotator: "x",
        logData: {
          text: "1\n",
          startByte: 1_000_002,
          endByte: 1_000_004,
          nodeIsActive: true,
          consoleAnnotator: "1",
        },
        result: {
          startByte: 1_000_000 - model.LOG_FETCH_SIZE,
          lines: ["xxx", "0", "1"],
          endByte: 1_000_004,
          consoleAnnotator: "1",
          hasTrailingNewLine: true,
        },
      },
      {
        clickMoreStartByte: 1_000_000 - model.LOG_FETCH_SIZE * 2,
        fetchStartByte: 1_000_000 - model.LOG_FETCH_SIZE * 2,
        fetchConsoleAnnotator: "",
        logData: {
          text: "yyy\nxxx\n0\n1\n",
          startByte: 1_000_000 - model.LOG_FETCH_SIZE * 2,
          endByte: 1_000_004,
          nodeIsActive: false,
          consoleAnnotator: "y",
        },
        result: {
          startByte: 1_000_000 - model.LOG_FETCH_SIZE * 2,
          lines: ["yyy", "xxx", "0", "1"],
          endByte: 1_000_004,
          consoleAnnotator: "y",
          stopTailing: true,
          hasTrailingNewLine: true,
        },
      },
    ],
  };

  for (const [name, evolutions] of Object.entries(scenarios)) {
    it(name, async function () {
      const props = { currentRunPath: "/run/1", currentRunStartTime: 1337 };

      const { result, unmount } = renderHook(() => useStepsPoller(props));

      for (const evolution of evolutions) {
        (model.getConsoleTextOffset as Mock).mockImplementation(
          (_url, stepId, startByte, consoleAnnotator) => {
            expect(stepId).to.equal("step-2");
            expect(startByte).to.equal(evolution.fetchStartByte);
            expect(consoleAnnotator).to.equal(evolution.fetchConsoleAnnotator);
            return Promise.resolve(evolution.logData);
          },
        );
        await act(() =>
          result.current.fetchLogText("step-2", evolution.clickMoreStartByte),
        );
        await waitFor(() => {
          expectSameStepBuffer(
            result.current.stepBuffers.get("step-2"),
            evolution.result,
          );
        });
      }

      unmount();
    });
  }
});

function expectSameStepBuffer(a?: StepLogBufferInfo, b?: StepLogBufferInfo) {
  // Ignore lastFetched timestamp when comparing two buffers.
  expect({ ...a, lastFetched: 0 }).to.deep.equal({ ...b, lastFetched: 0 });
}

it("opens the early console from the URL", async () => {
  window.history.replaceState({}, "", "?selected-node=-1");
  const { result, unmount } = renderHook(() =>
    useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
  );

  await waitFor(() => expect(result.current.showEarlyConsoleText).toBe(true));
  unmount();
});

describe("when the page scrolls to the tailed step", () => {
  const originalScrollY = Object.getOwnPropertyDescriptor(window, "scrollY")!;

  afterEach(() => {
    Object.defineProperty(window, "scrollY", originalScrollY);
    vi.unstubAllGlobals();
  });

  function scrollPageTo(scrollY: number) {
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: scrollY,
    });
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
  }

  async function renderScrolledToTail() {
    const hook = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );
    await waitFor(() =>
      expect(hook.result.current.expandedSteps).toContain("step-2"),
    );
    // Let the stage-switch scroll guard expire.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const element = document.createElement("div");
    element.scrollIntoView = vi.fn();
    hook.result.current.scrollToTail("step-2", element);
    expect(element.scrollIntoView).toHaveBeenCalled();
    scrollPageTo(179.03);
    expect(hook.result.current.tailLogs).toBe(true);
    return hook;
  }

  it("keeps tailing when the browser then corrects the position", async () => {
    const { result, unmount } = await renderScrolledToTail();

    scrollPageTo(179);
    scrollPageTo(178.1);

    expect(result.current.tailLogs).toBe(true);
    unmount();
  });

  it("keeps tailing when the browser corrects the position while zoomed out", async () => {
    vi.stubGlobal("devicePixelRatio", 0.67);
    const { result, unmount } = await renderScrolledToTail();

    scrollPageTo(177.53);

    expect(result.current.tailLogs).toBe(true);
    unmount();
  });

  it("stops tailing when the user then scrolls", async () => {
    const { result, unmount } = await renderScrolledToTail();

    scrollPageTo(139);

    expect(result.current.tailLogs).toBe(false);
    unmount();
  });

  it("stops tailing when the user then scrolls slowly", async () => {
    const { result, unmount } = await renderScrolledToTail();

    scrollPageTo(178.5);
    scrollPageTo(177.5);

    expect(result.current.tailLogs).toBe(false);
    unmount();
  });
});

describe("when tailing is resumed in a stage", () => {
  type MockStage = {
    id: string;
    name: string;
    state: string;
    children: never[];
  };
  let stages: MockStage[];
  let steps: { id: string; title: string; stageId: string; state: string }[];

  function setStates(
    stageStates: Record<string, string>,
    stepStates = stageStates,
  ) {
    stages = stages.map((stage) => ({
      ...stage,
      state: stageStates[stage.id],
    }));
    steps = steps.map((step) => ({ ...step, state: stepStates[step.stageId] }));
    (model.getRunSteps as Mock).mockResolvedValue({ steps });
  }

  beforeEach(() => {
    stages = ["a", "b", "after"].map((id) => ({
      id,
      name: id,
      state: "",
      children: [],
    }));
    steps = ["b", "a", "after"].map((stageId) => ({
      id: `${stageId}-step`,
      title: stageId,
      stageId,
      state: "",
    }));
    setStates({ a: "running", b: "running", after: "queued" });
    (useRunPoller as Mock).mockImplementation(() => ({
      run: { stages, complete: false },
    }));
  });

  afterEach(() => {
    (useRunPoller as Mock).mockImplementation(() => ({
      run: { stages: mockStages, complete: false },
    }));
  });

  async function renderTailing() {
    const hook = renderHook(() =>
      useStepsPoller({ currentRunPath: "/run/1", currentRunStartTime: 1337 }),
    );
    await waitFor(() => expect(hook.result.current.openStage?.id).toBe("b"));
    return hook;
  }

  it("keeps tailing the next running stage once it finishes", async () => {
    const { result, rerender, unmount } = await renderTailing();
    act(() => result.current.stopTailingLogs());
    act(() => result.current.handleStageSelect("a"));
    await waitFor(() => expect(result.current.openStage?.id).toBe("a"));
    act(() => result.current.startTailingLogs());
    expect(result.current.tailLogs).toBe(true);

    // Another stage running alongside doesn't take over while "a" runs.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(result.current.openStage?.id).toBe("a");

    setStates({ a: "success", b: "success", after: "running" });
    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));
    rerender();

    await waitFor(() => expect(result.current.openStage?.id).toBe("after"));
    expect(result.current.tailLogs).toBe(true);
    expect(result.current.expandedSteps).toContain("after-step");
    unmount();
  });

  it("stays on it between steps while it still runs", async () => {
    const { result, rerender, unmount } = await renderTailing();
    act(() => result.current.stopTailingLogs());
    act(() => result.current.handleStageSelect("a"));
    await waitFor(() => expect(result.current.openStage?.id).toBe("a"));
    act(() => result.current.startTailingLogs());

    // The stage's last known step is done, but its next step hasn't arrived yet.
    setStates(
      { a: "running", b: "running", after: "queued" },
      { a: "success", b: "running", after: "queued" },
    );
    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));
    rerender();
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(result.current.openStage?.id).toBe("a");
    expect(result.current.tailLogs).toBe(true);
    unmount();
  });

  it("stops tailing in a finished stage that a stale step reports running", async () => {
    setStates(
      { a: "success", b: "running", after: "queued" },
      { a: "running", b: "running", after: "queued" },
    );
    const { result, unmount } = await renderTailing();
    act(() => result.current.handleStageSelect("a"));
    await waitFor(() => expect(result.current.openStage?.id).toBe("a"));
    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));
    // A new steps poll, which still has the step running.
    setStates(
      { a: "success", b: "running", after: "queued" },
      { a: "running", b: "running", after: "queued" },
    );

    await waitFor(() => expect(result.current.tailLogs).toBe(false));
    expect(result.current.openStage?.id).toBe("a");
    unmount();
  });

  it("follows on from a paused stage that finishes between polls", async () => {
    setStates({ a: "paused", b: "running", after: "queued" });
    const { result, rerender, unmount } = await renderTailing();
    act(() => result.current.handleStageSelect("a"));
    await waitFor(() => expect(result.current.openStage?.id).toBe("a"));

    setStates({ a: "success", b: "running", after: "queued" });
    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));
    rerender();

    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    expect(result.current.tailLogs).toBe(true);
    unmount();
  });

  it("follows on when the log finishes after the last status poll", async () => {
    const { result, unmount } = await renderTailing();
    act(() => result.current.handleStageSelect("a"));
    await waitFor(() => expect(result.current.openStage?.id).toBe("a"));
    await new Promise((resolve) => setTimeout(resolve, 150));

    // The final statuses arrive, and every later poll is identical.
    setStates({ a: "success", b: "running", after: "queued" });
    (model.getRunSteps as Mock).mockResolvedValue({ steps, raw: "stable" });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(result.current.openStage?.id).toBe("a");

    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));

    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    expect(result.current.tailLogs).toBe(true);
    unmount();
  });

  it("follows on from a stage whose last step fails when failed steps are not expanded", async () => {
    const { result, unmount } = renderHook(() =>
      useStepsPoller({
        currentRunPath: "/run/1",
        currentRunStartTime: 1337,
        expandFailedSteps: false,
      }),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    act(() => result.current.stopTailingLogs());
    act(() => result.current.handleStageSelect("a"));
    await waitFor(() => expect(result.current.openStage?.id).toBe("a"));
    act(() => result.current.startTailingLogs());
    await new Promise((resolve) => setTimeout(resolve, 150));

    // A new last step fails between two polls, so it stays collapsed and its log is never loaded.
    setStates({ a: "failure", b: "running", after: "queued" });
    steps = [
      ...steps.map((step) =>
        step.stageId === "a" ? { ...step, state: "success" } : step,
      ),
      { id: "a-error", title: "error", stageId: "a", state: "failure" },
    ];
    (model.getRunSteps as Mock).mockResolvedValue({ steps });

    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    expect(result.current.tailLogs).toBe(true);
    expect(result.current.expandedSteps).not.toContain("a-error");
    unmount();
  });

  it("waits for the log of an open step that fails before following on when failed steps are not expanded", async () => {
    const { result, unmount } = renderHook(() =>
      useStepsPoller({
        currentRunPath: "/run/1",
        currentRunStartTime: 1337,
        expandFailedSteps: false,
      }),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    act(() => result.current.stopTailingLogs());
    act(() => result.current.handleStageSelect("a"));
    await waitFor(() => expect(result.current.openStage?.id).toBe("a"));
    act(() => result.current.startTailingLogs());
    await waitFor(() =>
      expect(result.current.expandedSteps).toContain("a-step"),
    );
    // Part of the running step's log has been read.
    (model.getConsoleTextOffset as Mock).mockResolvedValueOnce({
      consoleAnnotator: "",
      text: "log line\n",
      startByte: 0,
      endByte: 100,
      nodeIsActive: true,
    });
    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));

    // The open step fails and its stage finishes while "b" still runs.
    setStates({ a: "failure", b: "running", after: "queued" });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(result.current.openStage?.id).toBe("a");

    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));
    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    expect(result.current.tailLogs).toBe(true);
    unmount();
  });

  it("follows on from a failed step collapsed before its log is loaded when failed steps are not expanded", async () => {
    const { result, unmount } = renderHook(() =>
      useStepsPoller({
        currentRunPath: "/run/1",
        currentRunStartTime: 1337,
        expandFailedSteps: false,
      }),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    act(() => result.current.stopTailingLogs());
    act(() => result.current.handleStageSelect("a"));
    await waitFor(() => expect(result.current.openStage?.id).toBe("a"));
    act(() => result.current.startTailingLogs());
    await waitFor(() =>
      expect(result.current.expandedSteps).toContain("a-step"),
    );
    // Part of the running step's log has been read.
    (model.getConsoleTextOffset as Mock).mockResolvedValueOnce({
      consoleAnnotator: "",
      text: "log line\n",
      startByte: 0,
      endByte: 100,
      nodeIsActive: true,
    });
    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));

    // The open step fails and its stage finishes while "b" still runs.
    setStates({ a: "failure", b: "running", after: "queued" });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(result.current.openStage?.id).toBe("a");

    // A collapsed step stops loading its log, so there is nothing left to wait for.
    act(() =>
      result.current.collapseAllForStage(result.current.openStageSteps),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    expect(result.current.tailLogs).toBe(true);
    unmount();
  });

  it("stops tailing once a finished stage selected while tailing is loaded", async () => {
    setStates({ a: "success", b: "running", after: "queued" });
    const { result, unmount } = await renderTailing();
    act(() => result.current.handleStageSelect("a"));
    await act(() => result.current.fetchLogText("a-step", TAIL_CONSOLE_LOG));
    setStates({ a: "success", b: "running", after: "queued" });

    await waitFor(() => expect(result.current.tailLogs).toBe(false));
    expect(result.current.openStage?.id).toBe("a");
    unmount();
  });

  it("stops tailing in a finished stage whose last step failed when failed steps are not expanded", async () => {
    setStates({ a: "failure", b: "running", after: "queued" });
    const { result, unmount } = renderHook(() =>
      useStepsPoller({
        currentRunPath: "/run/1",
        currentRunStartTime: 1337,
        expandFailedSteps: false,
      }),
    );
    await waitFor(() => expect(result.current.openStage?.id).toBe("b"));
    act(() => result.current.handleStageSelect("a"));

    // The failed step stays collapsed, so there is no log to wait for.
    await waitFor(() => expect(result.current.tailLogs).toBe(false));
    expect(result.current.openStage?.id).toBe("a");
    expect(result.current.expandedSteps).not.toContain("a-step");
    unmount();
  });
});
