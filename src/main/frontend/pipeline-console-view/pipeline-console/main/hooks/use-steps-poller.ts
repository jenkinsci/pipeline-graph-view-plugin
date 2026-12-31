import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import useRunPoller from "../../../../common/tree-api.ts";
import { refreshStagesFromSteps } from "../../../../common/utils/refresh-stages-from-steps.ts";
import { usePolling } from "../../../../common/utils/use-polling.ts";
import {
  AllStepsData,
  getConsoleTextOffset,
  getExceptionText,
  getRunSteps,
  POLL_INTERVAL,
  Result,
  StageInfo,
  StepInfo,
  StepLogBufferInfo,
  TAIL_CONSOLE_LOG,
} from "../PipelineConsoleModel.tsx";

async function updateStepBuffer(
  url: string,
  stepBuffer: StepLogBufferInfo,
  stepId: string,
  startByte: number,
): Promise<void> {
  const isTailing = startByte === TAIL_CONSOLE_LOG;
  if (isTailing && stepBuffer.stopTailing) {
    // We've already reached the end of the log.
    return;
  }
  if (
    !isTailing &&
    stepBuffer.startByte <= startByte &&
    startByte <= stepBuffer.endByte
  ) {
    // Duplicate click on "There's more to see - XMiB of logs hidden".
    return;
  }
  let consoleAnnotator = "";
  // Fetching earlier text: start at a line break before the current start.
  const searchNewLineUntil =
    !isTailing && startByte > 0 && startByte < stepBuffer.startByte
      ? stepBuffer.startByte
      : undefined;
  if (isTailing) {
    startByte = stepBuffer.endByte;
    consoleAnnotator = stepBuffer.consoleAnnotator || "";
    if (stepBuffer.lastFetched) {
      // Slow down incremental fetch to POLL_INTERVAL.
      const msSinceLastFetch = performance.now() - stepBuffer.lastFetched;
      const backOff = POLL_INTERVAL - msSinceLastFetch;
      await new Promise((resolve) => setTimeout(resolve, backOff));
    }
  }
  stepBuffer.lastFetched = performance.now();
  const response = await getConsoleTextOffset(
    url,
    stepId,
    startByte,
    consoleAnnotator,
    searchNewLineUntil,
  );
  if (!response) {
    // Request failed.
    return;
  }

  const newLogLines = response.text.split("\n");
  const hasTrailingNewLine = response.text.endsWith("\n");
  if (!response.text || hasTrailingNewLine) {
    // Remove trailing empty new line caused by a) splitting an empty string or b) a trailing new line character in the response.
    newLogLines.pop();
  }

  const exceptionText = stepBuffer.exceptionText || [];
  if (stepBuffer.endByte > 0 && stepBuffer.endByte === startByte) {
    if (newLogLines.length > 0) {
      stepBuffer.lines.length -= exceptionText.length;
      if (
        !stepBuffer.hasTrailingNewLine &&
        stepBuffer.lines.length > 0 &&
        newLogLines.length > 0
      ) {
        // Combine a previously broken up line back together.
        stepBuffer.lines[stepBuffer.lines.length - 1] += newLogLines.shift();
      }
      stepBuffer.lines = [
        ...stepBuffer.lines,
        ...newLogLines,
        ...exceptionText,
      ];
    }
  } else {
    stepBuffer.lines = newLogLines.concat(exceptionText);
    stepBuffer.startByte = response.startByte;
  }

  stepBuffer.endByte = response.endByte;
  // Nothing new was rendered, so keep the current annotator.
  if (startByte !== response.endByte) {
    stepBuffer.consoleAnnotator = response.consoleAnnotator;
  }
  if (response.text) {
    // Only overwrite when more text was available.
    stepBuffer.hasTrailingNewLine = hasTrailingNewLine;
  }
  if (!response.nodeIsActive) {
    // We've reached the end of the log now.
    stepBuffer.stopTailing = true;
  }
}

function findStage(stages: StageInfo[], id: string): StageInfo | null {
  for (const stage of stages) {
    if (String(stage.id) === id) return stage;
    if (stage.children?.length) {
      const child = findStage(stage.children, id);
      if (child) return child;
    }
  }
  return null;
}

// The graph's start node, which opens the console text from before the first stage.
const EARLY_CONSOLE_STAGE_ID = "-1";

function getDefaultSelectedStep(
  steps: StepInfo[],
  runIsComplete: boolean,
  failedNodeId?: string,
) {
  let selectedStep = steps.find((step) => step !== undefined);
  if (!steps || steps.length === 0 || !selectedStep) {
    return null;
  }
  if (runIsComplete && failedNodeId) {
    const failedStep = steps.find((step) => step.id === failedNodeId);
    if (failedStep) return failedStep;
  }
  let lastFailedStep: StepInfo | undefined;
  let firstAbortedStep: StepInfo | undefined;
  let firstUnstableStep: StepInfo | undefined;
  for (const step of steps) {
    const stepResult = step.state.toLowerCase() as Result;
    const selectedStepResult = selectedStep?.state.toLowerCase() as Result;
    switch (stepResult) {
      case Result.running:
      case Result.queued:
      case Result.paused:
        // Return first running/queued/paused step.
        return step;
      case Result.failure:
        // The run carried on after any earlier failure, e.g. one ignored by catchError.
        // Steps are sorted by stage first, so the ids tell which one started last.
        if (
          runIsComplete &&
          (!lastFailedStep || Number(step.id) > Number(lastFailedStep.id))
        ) {
          lastFailedStep = step;
        }
        continue;
      case Result.aborted:
        if (runIsComplete) {
          // A failed step still wins, e.g. when it aborted the other parallel branches.
          firstAbortedStep ??= step;
        }
        continue;
      case Result.unstable:
        if (runIsComplete) {
          // A later failed or aborted step still wins.
          firstUnstableStep ??= step;
        }
        continue;
      default:
        // Otherwise select the step with the worst result with the largest id - e.g. (last step if all successful).
        if (selectedStepResult && stepResult <= selectedStepResult) {
          selectedStep = step;
        }
    }
  }
  return (
    lastFailedStep ?? firstAbortedStep ?? firstUnstableStep ?? selectedStep
  );
}

// Firefox can follow up a programmatic scroll with another one of a single screen pixel,
// which is more than 1px when zoomed out. The 0.1 allows for rounding.
function maxScrollCorrection() {
  return Math.max(1, 1 / window.devicePixelRatio) + 0.1;
}

function isFailedStep(step: StepInfo) {
  switch (step.state.toLowerCase() as Result) {
    case Result.unstable:
    case Result.failure:
    case Result.aborted:
      return true;
    default:
      return false;
  }
}

async function fetchStepLogDetail(
  stepBuffers: Map<string, StepLogBufferInfo>,
  stepId: string,
  queue: "pending" | "pendingExceptionText",
  fn: (stepBuffer: StepLogBufferInfo) => Promise<void>,
): Promise<StepLogBufferInfo> {
  let stepBuffer = stepBuffers.get(stepId);
  if (!stepBuffer) {
    stepBuffer = { lines: [], startByte: 0, endByte: TAIL_CONSOLE_LOG };
    stepBuffers.set(stepId, stepBuffer);
  }
  // Cheap FIFO queue to avoid duplicate fetches.
  const promise = (stepBuffer[queue] || Promise.resolve()).finally(() =>
    fn(stepBuffer),
  );
  stepBuffer[queue] = promise;
  try {
    await promise;
  } finally {
    if (stepBuffer[queue] === promise) {
      delete stepBuffer[queue];
    }
  }
  return stepBuffer;
}

export function useStepsPoller({
  currentRunPath,
  previousRunPath,
  currentRunStartTime,
  previousRunStartTime,
  expandFailedSteps = true,
}: RunPollerProps) {
  const { run, loading } = useRunPoller({
    currentRunPath,
    previousRunPath,
    currentRunStartTime,
    previousRunStartTime,
  });
  const fetchRunSteps = useCallback(
    () => getRunSteps(currentRunPath, currentRunStartTime),
    [currentRunPath, currentRunStartTime],
  );
  const {
    data: { steps, runIsComplete, failedNodeId },
  } = usePolling<AllStepsData>(fetchRunSteps, POLL_INTERVAL, "runIsComplete", {
    steps: [],
    runIsComplete: false,
  });
  run.stages = refreshStagesFromSteps(run.stages, steps);

  const [openStageId, setOpenStageId] = useState("");
  const openStage = useMemo(() => {
    if (openStageId) {
      return findStage(run.stages, openStageId);
    }
    // Default-select the only stage when there's nothing else to show — e.g. a
    // queued `node('label') { }` placeholder hasn't produced any steps yet, so
    // without this StageDetails would render nothing for the entire pipeline.
    if (run.stages.length === 1 && run.stages[0].placeholder) {
      return run.stages[0];
    }
    return null;
  }, [run.stages, openStageId]);
  // A stage can go away while the run is going, e.g. the stage holding a step that was paused
  // outside every stage, once that step resumes. Steps fetched before then still name it.
  const currentStageIds = useMemo(() => {
    const ids = new Set<string>();
    const collect = (stages: StageInfo[]) => {
      for (const stage of stages) {
        ids.add(String(stage.id));
        collect(stage.children);
      }
    };
    collect(run.stages);
    return ids;
  }, [run.stages]);
  const seenStageIds = useRef(new Set<string>());
  const goneStageIds = useRef(new Set<string>());
  useEffect(() => {
    for (const id of currentStageIds) {
      seenStageIds.current.add(id);
      goneStageIds.current.delete(id);
    }
    for (const id of seenStageIds.current) {
      if (!currentStageIds.has(id)) {
        goneStageIds.current.add(id);
      }
    }
  }, [currentStageIds]);

  const [expandedSteps, setExpandedSteps] = useState<string[]>([]);
  const collapsedSteps = useRef(new Set<string>());
  // Failed steps expanded for the user rather than by the user.
  const autoExpandedFailedSteps = useRef(new Set<string>());
  const tailStep = useRef("");

  const [tailLogs, setTailLogs] = useState(true);
  const [tailStage, setTailStage] = useState("");
  // The tailStage last seen unfinished, to tell a stage finishing under tailing from one opened after it finished.
  const tailStageSeenUnfinished = useRef("");
  // The tailed step whose log was last read to the end. The status polls may have stopped changing by then.
  const [tailStepLogDone, setTailStepLogDone] = useState("");
  // Make the latest tailLogs state available without a re-render.
  const tailLogsRef = useRef(tailLogs);
  const startTailingLogs = useCallback(() => {
    history.replaceState({}, "", "?"); // Unset query parameters.
    scrollToStepOnce.current = ""; // Unset from manually selected node.
    tailLogsRef.current = true;
    setTailLogs(true);
    if (openStage?.state === "running") {
      // Keep tailing in the current stage.
      setTailStage(openStageId);
    } else {
      // Select the next best stage using the default step.
      setTailStage("");
    }
  }, [openStageId, openStage?.state]);
  const stopTailingLogs = useCallback(() => {
    scrollToStepOnce.current = "";
    tailLogsRef.current = false;
    setTailLogs(false);
    setTailStage("");
  }, []);

  // "scroll" events do not have a flag for telling "user has scrolled" vs programmatic "element.scrollIntoView()" apart.
  // On a best-effort basis, we can infer from our state changes/DOM actions what was likely a programmatic event vs user action.
  const programmaticScroll = useRef(false);
  const switchingStage = useRef(false);
  useEffect(() => {
    if (!tailLogs) return;
    programmaticScroll.current = false;
    // Where the last scroll that wasn't the user's left the page.
    let settledScrollY: number | undefined;
    const handleScroll = () => {
      if (programmaticScroll.current) {
        programmaticScroll.current = false;
        settledScrollY = window.scrollY;
      } else if (switchingStage.current) {
        switchingStage.current = false;
        settledScrollY = window.scrollY;
      } else if (
        settledScrollY !== undefined &&
        Math.abs(window.scrollY - settledScrollY) <= maxScrollCorrection()
      ) {
        // The browser corrected the position. A user's scroll soon gets further away than that.
      } else {
        // The user has scrolled.
        stopTailingLogs();
      }
    };
    window.addEventListener("scroll", handleScroll);
    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, [stopTailingLogs, tailLogs]);

  useEffect(() => {
    if (!tailLogs) return;
    // Best effort to avoid false-positives when switching stages during tailing.
    // The incoming stage may be shorter and we will get a "scroll" event when the DOM changes.
    // The timing for the "scroll" event is up to the browser. Put an optimistic limit of 100ms in place to handle the case of no need to scroll.
    // In case we picked a limit that was too low, the tailing will stop early. The user can resume the tailing via the TailLogsButton.
    // Picking a limit that is too high will result in continuous tailing despite the user scrolling. The user can stop the tailing via the TailLogsButton.
    switchingStage.current = true;
    let timer = 0;
    const cleanup = () => {
      switchingStage.current = false;
      clearTimeout(timer);
      window.removeEventListener("scroll", cleanup);
    };
    timer = window.setTimeout(cleanup, 100);
    window.addEventListener("scroll", cleanup);
    return () => cleanup();
  }, [tailLogs, openStageId]);

  const scrollToStepOnce = useRef("");
  const scrollToTail = useCallback(
    (stepId: string, element: HTMLDivElement) => {
      const scrollDefaultStep =
        tailLogsRef.current && stepId === tailStep.current;
      if (!scrollDefaultStep) {
        if (stepId !== scrollToStepOnce.current) return;
        const stepBuffer = stepBuffersRef.current.get(stepId);
        if (!stepBuffer || stepBuffer.endByte === TAIL_CONSOLE_LOG) {
          // The initial fetch is still pending, avoid jumping back and forth.
          return;
        }
        scrollToStepOnce.current = "";
      }
      programmaticScroll.current = true;
      element.scrollIntoView({ block: "end" });
    },
    [],
  );

  const stepBuffersRef = useRef(new Map<string, StepLogBufferInfo>());
  const fetchLogText = useCallback(
    async (stepId: string, startByte: number) => {
      const stepBuffer = await fetchStepLogDetail(
        stepBuffersRef.current,
        stepId,
        "pending",
        (stepBuffer) =>
          updateStepBuffer(currentRunPath, stepBuffer, stepId, startByte),
      );
      if (stepBuffer.stopTailing && stepId === tailStep.current) {
        setTailStepLogDone(stepId);
      }
      return stepBuffer;
    },
    [currentRunPath],
  );

  const fetchExceptionText = useCallback(
    (stepId: string) =>
      fetchStepLogDetail(
        stepBuffersRef.current,
        stepId,
        "pendingExceptionText",
        async (stepBuffer: StepLogBufferInfo) => {
          if (stepBuffer.exceptionText?.length) return; // Already fetched
          stepBuffer.exceptionText = await getExceptionText(
            currentRunPath,
            stepId,
          );
          stepBuffer.lines = stepBuffer.lines.concat(stepBuffer.exceptionText);
        },
      ),
    [currentRunPath],
  );

  const expandLastStageStep = useCallback(
    (steps: StepInfo[], stageId: string) => {
      const stepsForStage = steps.filter((step) => step.stageId === stageId);
      if (stepsForStage.length === 0) return;

      const lastStep = stepsForStage[stepsForStage.length - 1];
      if (collapsedSteps.current.has(lastStep.id)) return;
      // Users can opt out of having a failed step opened for them.
      if (!expandFailedSteps && isFailedStep(lastStep)) return;
      if (isFailedStep(lastStep)) {
        autoExpandedFailedSteps.current.add(lastStep.id);
      }

      scrollToStepOnce.current = lastStep.id;
      setExpandedSteps([lastStep.id]);
    },
    [expandFailedSteps],
  );

  const parsedURLParams = useRef(false);
  useEffect(() => {
    if (parsedURLParams.current) return;
    const params = new URLSearchParams(document.location.search.substring(1));
    let selected = params.get("selected-node");
    if (!selected) {
      if (steps.length > 0 || run.stages.length > 0) {
        parsedURLParams.current = true;
      }
      return;
    }

    const step = steps.find((s) => s.id === selected);
    if (step) {
      parsedURLParams.current = true;
      stopTailingLogs();
      selected = step.stageId;
      scrollToStepOnce.current = step.id;
      setExpandedSteps([step.id]);
      const startByteParam = params.get("start-byte");
      if (startByteParam) {
        const startByte = parseInt(startByteParam);
        stepBuffersRef.current.set(step.id, {
          lines: [],
          startByte,
          endByte: startByte,
        });
      }
      setOpenStageId(selected);
      return;
    }

    if (
      selected !== EARLY_CONSOLE_STAGE_ID &&
      steps.length > 0 &&
      currentStageIds.size > 0 &&
      !currentStageIds.has(selected) &&
      !steps.some((s) => s.stageId === selected)
    ) {
      // Neither a step nor a stage, e.g. one that has since gone, so open the default stage.
      parsedURLParams.current = true;
      history.replaceState({}, "", "?");
      return;
    }

    if (steps.length > 0) {
      // Steps have arrived but `selected` matches none — assume it's a stage ID.
      parsedURLParams.current = true;
      stopTailingLogs();
      expandLastStageStep(steps, selected);
      setOpenStageId(selected);
      return;
    }

    // No steps yet (e.g. queued stage) — only honour the URL if `selected`
    // matches a known stage. Otherwise wait for steps to arrive.
    if (findStage(run.stages, selected)) {
      parsedURLParams.current = true;
      stopTailingLogs();
      setOpenStageId(selected);
    }
  }, [
    steps,
    run.stages,
    currentStageIds,
    expandLastStageStep,
    stopTailingLogs,
  ]);

  useEffect(() => {
    tailStageSeenUnfinished.current = "";
  }, [tailStage]);

  // A failed step left collapsed loads no log, so following on does not wait for it.
  const tailStageLastStep = tailStage
    ? steps.filter((step) => step.stageId === tailStage).pop()
    : undefined;
  const tailStepFailedAndCollapsed =
    !expandFailedSteps &&
    !!tailStageLastStep &&
    isFailedStep(tailStageLastStep) &&
    !expandedSteps.includes(tailStageLastStep.id);

  useEffect(() => {
    let defaultStep;
    const liveSteps = steps.filter(
      (step) => !goneStageIds.current.has(step.stageId),
    );
    if (tailStage) {
      defaultStep =
        liveSteps.filter((s) => s.stageId === tailStage).pop() || null;
      // The stage's own state, as its steps can lag behind it, or briefly show none running between two steps.
      const stageState =
        findStage(run.stages, tailStage)?.state ?? defaultStep?.state;
      if (
        stageState === Result.running ||
        stageState === Result.paused ||
        stageState === Result.queued
      ) {
        tailStageSeenUnfinished.current = tailStage;
      } else if (
        defaultStep &&
        (stepBuffersRef.current.get(defaultStep.id)?.stopTailing ||
          tailStepFailedAndCollapsed)
      ) {
        if (tailStageSeenUnfinished.current === tailStage) {
          // The stage finished while being tailed, so follow the run on to whatever runs next.
          setTailStage("");
          defaultStep = getDefaultSelectedStep(
            liveSteps,
            runIsComplete,
            failedNodeId,
          );
        } else {
          // A finished stage was opened and is fully loaded: leave it in place to read.
          stopTailingLogs();
        }
      }
    } else {
      defaultStep = getDefaultSelectedStep(
        liveSteps,
        runIsComplete,
        failedNodeId,
      );
    }
    if (!defaultStep) return;
    tailStep.current = defaultStep.id;
    if (!tailLogsRef.current) {
      // Tailing can stop (e.g. a scroll during page load) before any steps have arrived.
      // Still open a stage then, so the stage view isn't left blank.
      const stageId = defaultStep.stageId;
      setOpenStageId((current) => current || stageId);
      return;
    }
    setOpenStageId(defaultStep.stageId);
    if (collapsedSteps.current.has(defaultStep.id)) return;
    // Users can opt out of having a failed step opened for them.
    if (!expandFailedSteps && isFailedStep(defaultStep)) return;
    setExpandedSteps((prev) => {
      if (prev.includes(defaultStep.id)) return prev;
      if (isFailedStep(defaultStep)) {
        autoExpandedFailedSteps.current.add(defaultStep.id);
      }
      return [...prev, defaultStep.id];
    });
  }, [
    steps,
    run.stages,
    tailLogs,
    runIsComplete,
    failedNodeId,
    tailStage,
    tailStepLogDone,
    stopTailingLogs,
    currentStageIds,
    expandFailedSteps,
    tailStepFailedAndCollapsed,
  ]);

  // Collapse the failed steps that were expanded automatically once the user opts out.
  useEffect(() => {
    if (expandFailedSteps || autoExpandedFailedSteps.current.size === 0) return;
    const autoExpanded = new Set(autoExpandedFailedSteps.current);
    autoExpandedFailedSteps.current.clear();
    setExpandedSteps((prev) => prev.filter((id) => !autoExpanded.has(id)));
  }, [expandFailedSteps]);

  // Open another stage instead of nothing when the open one goes.
  useEffect(() => {
    if (!openStageId || !goneStageIds.current.has(openStageId)) return;
    const params = new URLSearchParams(document.location.search.substring(1));
    if (params.get("selected-node") === openStageId) {
      history.replaceState({}, "", "?");
    }
    setTailStage("");
    // While the steps still name the gone stage they're stale; the next steps update picks one.
    const stepsAreStale = steps.some((step) => step.stageId === openStageId);
    setOpenStageId(
      stepsAreStale
        ? ""
        : (getDefaultSelectedStep(
            steps.filter((step) => !goneStageIds.current.has(step.stageId)),
            runIsComplete,
            failedNodeId,
          )?.stageId ?? ""),
    );
  }, [openStageId, steps, runIsComplete, failedNodeId, currentStageIds]);

  const handleStageSelect = useCallback((nodeId: string) => {
    if (!nodeId) return;

    setTailStage(nodeId);
    setOpenStageId(nodeId);
  }, []);

  const onStepToggle = useCallback(
    (nodeId: string) => {
      stopTailingLogs();
      autoExpandedFailedSteps.current.delete(nodeId);
      setExpandedSteps((expandedSteps) => {
        if (!expandedSteps.includes(nodeId)) {
          collapsedSteps.current.delete(nodeId);
          return [...expandedSteps, nodeId];
        } else {
          collapsedSteps.current.add(nodeId);
          return expandedSteps.filter((id) => id !== nodeId);
        }
      });
    },
    [stopTailingLogs],
  );

  const expandAllForStage = useCallback((steps: StepInfo[]) => {
    steps.forEach((step) => autoExpandedFailedSteps.current.delete(step.id));
    setExpandedSteps((prev) => {
      return Array.from(new Set(prev.concat(steps.map((step) => step.id))));
    });
  }, []);

  const collapseAllForStage = useCallback((steps: StepInfo[]) => {
    setExpandedSteps((prev) => {
      const ids = new Set(steps.map((step) => step.id));
      return prev.filter((id) => !ids.has(id));
    });
  }, []);

  const openStageSteps = useMemo(() => {
    return steps.filter((step) => step.stageId === openStageId);
  }, [steps, openStageId]);

  const showEarlyConsoleText = openStageId === EARLY_CONSOLE_STAGE_ID;

  return {
    openStage,
    openStageSteps,
    stepBuffers: stepBuffersRef.current,
    expandedSteps,
    complete: runIsComplete,
    stages: run.stages,
    handleStageSelect,
    onStepToggle,
    fetchLogText,
    fetchExceptionText,
    loading,
    tailLogs,
    scrollToTail,
    startTailingLogs,
    stopTailingLogs,
    expandAllForStage,
    collapseAllForStage,
    showEarlyConsoleText,
  };
}

interface RunPollerProps {
  currentRunPath: string;
  previousRunPath?: string;
  currentRunStartTime: number;
  previousRunStartTime?: number;
  /**
   * Whether a failed step is expanded automatically, as the default step or as the last step of a
   * linked stage. Turning it off collapses the failed steps it expanded. Defaults to true.
   */
  expandFailedSteps?: boolean;
}
