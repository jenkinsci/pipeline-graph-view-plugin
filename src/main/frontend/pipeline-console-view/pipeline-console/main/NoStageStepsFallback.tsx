import { lazy, useEffect, useState } from "react";

import {
  getBuildConsoleTextOffset,
  StepLogBufferInfo,
} from "../../../common/RestClient.tsx";
import { prettySizeString } from "../../../common/utils/pretty-size.ts";
import { Result } from "../../../pipeline-graph-view/pipeline-graph/main/PipelineGraphModel.tsx";
import { TAIL_CONSOLE_LOG } from "./PipelineConsoleModel.tsx";

const ConsoleLogStream = lazy(() => import("./ConsoleLogStream.tsx"));

async function fetchData(url: string): Promise<StepLogBufferInfo> {
  const response = await getBuildConsoleTextOffset(url, TAIL_CONSOLE_LOG);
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

  useEffect(() => {
    fetchData(props.currentRunPath)
      .then((data) => {
        setLogBuffer(data);
        return data;
      })
      .catch((err) => console.log(err));
  }, [props.currentRunPath]);

  return (
    <div className={"pgv-stage-steps"}>
      <div className={"pgv-step-detail-group"}>
        {logBuffer.startByte > 0 && (
          <a
            href={`${props.currentRunPath}consoleFull`}
            className={
              "pgv-show-more-logs pgv-show-more-logs--no-step-header jenkins-button jenkins-!-warning-color"
            }
          >
            There’s more to see - {prettySizeString(logBuffer.startByte)} of
            logs hidden
          </a>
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
