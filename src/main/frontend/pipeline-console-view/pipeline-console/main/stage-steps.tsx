import "./stage-steps.scss";

import { StepInfo, StepLogBufferInfo } from "../../../common/RestClient.tsx";
import ConsoleLogCard from "./ConsoleLogCard.tsx";
import { Result, StageInfo } from "./PipelineConsoleModel.tsx";
import { useFilter } from "./providers/filter-provider.tsx";

export default function StageSteps({
  tailLogs,
  scrollToTail,
  stopTailingLogs,
  stage,
  stepBuffers,
  steps,
  onStepToggle,
  expandedSteps,
  fetchLogText,
  fetchExceptionText,
  currentRunPath,
}: StageStepsProps) {
  const { showHiddenSteps } = useFilter();

  const visibleSteps = steps.filter(
    (step) => showHiddenSteps || !step.flags?.hidden,
  );
  const longestDuration = visibleSteps.reduce(
    (longest, step) => Math.max(longest, completedDuration(step) ?? 0),
    0,
  );

  if (steps.length === 0) {
    return null;
  }

  return (
    <div
      className={"pgv-stage-steps"}
      key={`stage-steps-container-${stage ? stage.id : "unk"}`}
    >
      {visibleSteps.map((stepItemData) => {
        const duration = completedDuration(stepItemData);
        return (
          <ConsoleLogCard
            tailLogs={tailLogs}
            scrollToTail={scrollToTail}
            stopTailingLogs={stopTailingLogs}
            step={stepItemData}
            durationFraction={
              duration !== undefined && longestDuration > 0
                ? duration / longestDuration
                : undefined
            }
            stepBuffers={stepBuffers}
            onStepToggle={onStepToggle}
            isExpanded={expandedSteps.includes(stepItemData.id)}
            fetchLogText={fetchLogText}
            fetchExceptionText={fetchExceptionText}
            currentRunPath={currentRunPath}
            key={`step-console-card-${stepItemData.id}`}
          />
        );
      })}
    </div>
  );
}

// Compare only completed steps actually displayed as console cards. In-progress
// durations are provisional and would make the relative lengths fluctuate.
function completedDuration(step: StepInfo): number | undefined {
  if (
    step.inputStep ||
    step.state === Result.running ||
    step.state === Result.queued ||
    step.state === Result.paused ||
    step.state === Result.unknown ||
    !Number.isFinite(step.totalDurationMillis) ||
    step.totalDurationMillis < 0
  ) {
    return undefined;
  }
  return step.totalDurationMillis;
}

export interface StageStepsProps {
  stage: StageInfo | null;
  steps: Array<StepInfo>;
  stepBuffers: Map<string, StepLogBufferInfo>;
  expandedSteps: string[];
  onStepToggle: (nodeId: string) => void;
  fetchLogText: (
    stepId: string,
    startByte: number,
  ) => Promise<StepLogBufferInfo>;
  fetchExceptionText: (stepId: string) => Promise<StepLogBufferInfo>;
  tailLogs: boolean;
  scrollToTail: (stepId: string, element: HTMLDivElement) => void;
  stopTailingLogs: () => void;
  currentRunPath: string;
}
