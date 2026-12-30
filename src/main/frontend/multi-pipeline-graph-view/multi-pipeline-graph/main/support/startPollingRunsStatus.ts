import { RunInfo } from "../MultiPipelineGraphModel.ts";

/**
 * Polls the job's recent runs until the returned function is called. The runs are only passed on
 * when they've changed, so an unchanged job doesn't re-render every poll.
 *
 * @returns stops polling
 */
export default function startPollingRunsStatus(
  pathPrefix: string,
  onFetchSuccess: (data: Array<RunInfo>) => void,
  onFetchError: (err: Error) => void,
  interval = 10000,
): () => void {
  const path = pathPrefix + "multi-pipeline-graph/runs";
  let stopped = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let previous: string | undefined;

  async function fetchPipelineData() {
    try {
      const res = await fetch(path);
      const text = await res.text();
      if (!stopped && text !== previous) {
        const { data } = JSON.parse(text);
        previous = text;
        onFetchSuccess(data);
      }
    } catch (err) {
      // TODO: implement exponential backoff of the timeout interval
      if (!stopped) {
        onFetchError(err as Error);
      }
    } finally {
      if (!stopped) {
        timeout = setTimeout(() => fetchPipelineData(), interval);
      }
    }
  }
  fetchPipelineData();

  return () => {
    stopped = true;
    clearTimeout(timeout);
  };
}
