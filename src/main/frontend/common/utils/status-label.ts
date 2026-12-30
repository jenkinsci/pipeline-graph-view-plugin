import { Result } from "../../pipeline-graph-view/pipeline-graph/main/PipelineGraphModel.tsx";
import { LocalizedMessageKey, useMessages } from "../i18n/index.ts";

const STATUS_LABELS: Partial<Record<Result, LocalizedMessageKey>> = {
  [Result.success]: LocalizedMessageKey.statusSuccess,
  [Result.failure]: LocalizedMessageKey.statusFailure,
  [Result.unstable]: LocalizedMessageKey.statusUnstable,
  [Result.aborted]: LocalizedMessageKey.statusAborted,
  [Result.skipped]: LocalizedMessageKey.statusSkipped,
  [Result.paused]: LocalizedMessageKey.statusPaused,
  [Result.running]: LocalizedMessageKey.statusRunning,
  [Result.not_built]: LocalizedMessageKey.statusNotBuilt,
  [Result.queued]: LocalizedMessageKey.statusQueued,
};

export function useStatusLabel(): (result: Result) => string | undefined {
  const messages = useMessages();
  return (result) => {
    const key = STATUS_LABELS[result];
    return key && messages.format(key);
  };
}

/** Describes the result of a placeholder stage, which is how it went in the previous run. */
export function usePreviousRunLabel(): (result: Result) => string {
  const messages = useMessages();
  const statusLabel = useStatusLabel();
  return (result) =>
    messages.format(LocalizedMessageKey.previousRun, {
      0: statusLabel(result) ?? result,
    });
}
