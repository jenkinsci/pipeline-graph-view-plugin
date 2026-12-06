import { lazy, useCallback, useEffect, useState } from "react";

import {
  getBuildConsoleTextOffset,
  StepLogBufferInfo,
} from "../../../common/RestClient.tsx";
import { prettySizeString } from "../../../common/utils/pretty-size.ts";
import { Result } from "../../../pipeline-graph-view/pipeline-graph/main/PipelineGraphModel.tsx";
import { TAIL_CONSOLE_LOG } from "./PipelineConsoleModel.tsx";

const ConsoleLogStream = lazy(() => import("./ConsoleLogStream.tsx"));

// Line numbers count from the start of the fetched text, so a line permalink
// (`?start-byte=N&selected-node=#log--L`, or `#log-L` in links copied before
// line ids had a step id) only points at the right line when the log is
// fetched from the same offset it was copied from.
function linkedStartByte(): number | undefined {
  if (!/^#log--?\d+$/.test(window.location.hash)) return undefined;
  const param = new URLSearchParams(window.location.search).get("start-byte");
  if (param === null || !/^\d+$/.test(param)) return undefined;
  const startByte = Number(param);
  return Number.isSafeInteger(startByte) ? startByte : undefined;
}

async function fetchData(
  url: string,
  startByte: number,
  searchNewLineUntil?: number,
): Promise<StepLogBufferInfo> {
  const response = await getBuildConsoleTextOffset(
    url,
    startByte,
    searchNewLineUntil,
  );
  if (!response) {
    return { lines: [], startByte: 0, endByte: 0 };
  }

  const lines = response.text.split("\n");
  const hasTrailingNewLine = response.text.endsWith("\n");
  if (!response.text || hasTrailingNewLine) {
    // Splitting an empty string or a text ending in a new line leaves an empty last line.
    lines.pop();
  }

  return {
    lines,
    startByte: response.startByte,
    endByte: response.endByte,
    hasTrailingNewLine,
  };
}

interface NoStageStepsFallbackProps {
  currentRunPath: string;
  tailLogs: boolean;
  scrollToTail: (stepId: string, element: HTMLDivElement) => void;
}

export function NoStageStepsFallback(props: NoStageStepsFallbackProps) {
  const [logBuffer, setLogBuffer] = useState<StepLogBufferInfo>({
    lines: [],
    startByte: 0,
    endByte: 0,
  });

  const loadLog = useCallback(
    (startByte: number, searchNewLineUntil?: number) => {
      fetchData(props.currentRunPath, startByte, searchNewLineUntil)
        .then((data) => {
          setLogBuffer(data);
          return data;
        })
        .catch((err) => console.log(err));
    },
    [props.currentRunPath],
  );

  useEffect(() => {
    loadLog(linkedStartByte() ?? TAIL_CONSOLE_LOG);
  }, [loadLog]);

  const showMoreLogs = () => {
    // Double the amount of fetched logs with every click.
    const alreadyFetched = logBuffer.endByte - logBuffer.startByte;
    const startByte = Math.max(0, logBuffer.startByte - alreadyFetched);
    loadLog(startByte, startByte > 0 ? logBuffer.startByte : undefined);
  };

  return (
    <div className={"pgv-stage-steps"}>
      <div className={"pgv-step-detail-group"}>
        {logBuffer.startByte > 0 && (
          <button
            onClick={showMoreLogs}
            className={
              "pgv-show-more-logs pgv-show-more-logs--no-step-header jenkins-button jenkins-!-warning-color"
            }
          >
            There’s more to see - {prettySizeString(logBuffer.startByte)} of
            logs hidden
          </button>
        )}
        <ConsoleLogStream
          {...props}
          logBuffer={logBuffer}
          updateLogBufferIfChanged={() => {}}
          fetchLogText={async () => logBuffer}
          stopTailingLogs={() => {}}
          stepId={""}
          stepState={Result.success}
          fetchExceptionText={async () => logBuffer}
          currentRunPath={props.currentRunPath}
        />
      </div>
    </div>
  );
}
