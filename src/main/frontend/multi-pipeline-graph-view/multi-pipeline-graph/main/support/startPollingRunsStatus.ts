import { RunInfo } from "../MultiPipelineGraphModel.ts";

/**
 * Polls the job's recent runs until the returned function is called. The runs are only passed on
 * when they've changed, so an unchanged job doesn't re-render every poll.
 *
 * @param limit how many of the most recent runs to fetch, the server's default when not given
 * @returns stops polling
 */
export default function startPollingRunsStatus(
  pathPrefix: string,
  onFetchSuccess: (data: Array<RunInfo>, next?: string) => void,
  onFetchError: (err: Error) => void,
  interval = 10000,
  limit?: number,
  query: Record<string, string> = {},
): () => void {
  const params = new URLSearchParams(query);
  if (limit !== undefined) params.set("limit", String(limit));
  const path =
    pathPrefix +
    "multi-pipeline-graph/runs" +
    (params.size ? "?" + params : "");
  let stopped = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let previous: string | undefined;

  async function fetchPipelineData() {
    try {
      const res = await fetch(path);
      if (!res.ok) throw new Error(String(res.status));
      const next = res.headers.get("X-Next-Build") ?? undefined;
      const text = await res.text();
      const signature = JSON.stringify([next, text]);
      if (!stopped && signature !== previous) {
        const { data } = JSON.parse(text);
        previous = signature;
        onFetchSuccess(data, next);
      }
    } catch (err) {
      // TODO: implement exponential backoff of the timeout interval
      if (!stopped) {
        previous = undefined;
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
