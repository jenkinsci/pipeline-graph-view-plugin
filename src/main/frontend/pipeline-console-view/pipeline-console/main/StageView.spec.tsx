/** * @vitest-environment jsdom */

import { act, render, screen } from "@testing-library/react";
import { TextEncoder } from "util";
import { vi } from "vitest";

import { Result, StageInfo, StepInfo } from "./PipelineConsoleModel.tsx";
import { FilterProvider } from "./providers/filter-provider.tsx";
import StageSteps from "./stage-steps.tsx";
import StageView from "./StageView.tsx";

(globalThis as any).TextEncoder = TextEncoder;

const mockBuffer = { lines: [], startByte: 0, endByte: 0 };

const mockStage: StageInfo = {
  id: 1,
  name: "Build Stage",
  state: Result.success,
  skeleton: false,
  children: [],
  type: "STAGE",
  title: "Build",
  pauseDurationMillis: 0,
  startTimeMillis: Date.now(),
  totalDurationMillis: 10000,
  agent: "",
  url: "",
};

const mockSteps: StepInfo[] = [
  {
    id: "step-1",
    title: "Step 1",
    stageId: "stage-1",
    state: Result.running,
    name: "",
    type: "",
    pauseDurationMillis: 0,
    startTimeMillis: 0,
    totalDurationMillis: 0,
  },
];

describe("StageView", () => {
  it("renders StageDetails and StageSteps with provided props", async () => {
    await act(async () => {
      render(
        <FilterProvider>
          <StageView
            currentRunPath="/jenkins/job/name/1/"
            tailLogs={false}
            scrollToTail={() => {}}
            stopTailingLogs={() => {}}
            stage={mockStage}
            steps={mockSteps}
            stepBuffers={new Map()}
            expandedSteps={["step-1"]}
            onStepToggle={vi.fn()}
            fetchLogText={async () => mockBuffer}
            fetchExceptionText={async () => mockBuffer}
            expandAllForStage={() => {}}
            collapseAllForStage={() => {}}
          />
        </FilterProvider>,
      );
    });

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Build Stage",
    );
    expect(screen.getByText("Step 1")).toBeInTheDocument();
  });
});

describe("StageSteps relative durations", () => {
  function step(
    id: string,
    duration: number,
    changes?: Partial<StepInfo>,
  ): StepInfo {
    return {
      ...mockSteps[0],
      id,
      title: id,
      state: Result.success,
      totalDurationMillis: duration,
      ...changes,
    };
  }

  function stepsView(steps: StepInfo[]) {
    return (
      <FilterProvider>
        <StageSteps
          currentRunPath="/jenkins/job/name/1/"
          tailLogs={false}
          scrollToTail={() => {}}
          stopTailingLogs={() => {}}
          stage={mockStage}
          steps={steps}
          stepBuffers={new Map()}
          expandedSteps={[]}
          onStepToggle={vi.fn()}
          fetchLogText={async () => mockBuffer}
          fetchExceptionText={async () => mockBuffer}
        />
      </FilterProvider>
    );
  }

  function durationBar(title: string) {
    return screen
      .getByText(title)
      .closest(".pgv-step-detail-group")
      ?.querySelector(".pgv-step-duration-bar");
  }

  it("scales bars against completed visible steps and preserves duration text", () => {
    render(
      stepsView([
        step("Small", 41),
        step("Medium", 300_000),
        step("Slow", 600_000),
        step("Equally slow", 600_000),
        step("Still running", 1_800_000, { state: Result.running }),
        step("Hidden", 3_600_000, { flags: { hidden: true } }),
        step("Instant", 0),
      ]),
    );

    expect(durationBar("Small")?.firstElementChild).toHaveStyle({
      width: `${(41 / 600_000) * 100}%`,
    });
    expect(durationBar("Medium")?.firstElementChild).toHaveStyle({
      width: "50%",
    });
    expect(durationBar("Slow")?.firstElementChild).toHaveStyle({
      width: "100%",
    });
    expect(durationBar("Equally slow")?.firstElementChild).toHaveStyle({
      width: "100%",
    });
    expect(durationBar("Instant")?.firstElementChild).toHaveStyle({
      width: "0%",
    });
    expect(durationBar("Slow")).toHaveAttribute("aria-hidden", "true");
    expect(durationBar("Still running")).toBeNull();
    expect(screen.queryByText("Hidden")).not.toBeInTheDocument();
    expect(screen.getAllByText("10m")).toHaveLength(2);
  });

  it("does not draw bars when there is no positive completed duration", () => {
    const { container } = render(
      stepsView([
        step("Instant", 0),
        step("Still running", 1_800_000, { state: Result.running }),
      ]),
    );
    expect(container.querySelector(".pgv-step-duration-bar")).toBeNull();
  });
});
