import { useEffect, useState } from "react";

import { RunInfo } from "../multi-pipeline-graph-view/multi-pipeline-graph/main/MultiPipelineGraphModel.ts";

const POLL_MILLIS = 10_000;

interface BuildHistory {
  /** The matching builds, newest first. Undefined until some have loaded. */
  runs?: RunInfo[];
  /** Whether the runs are still those of the previous query, or not all found yet. */
  loading: boolean;
  failed: boolean;
}

/**
 * Loads the job's builds that match, and keeps them up to date. The builds from before a change of
 * query are returned until there are new ones to replace them with.
 *
 * @param limit how many builds to load
 * @param search what to search the builds for, as on the job page
 * @param status the statuses to show separated by commas, or every status when empty
 * @param start the build to start from, going back in time, or the latest when not given
 */
export default function useBuildHistory(
  jobPath: string,
  limit: number,
  search: string,
  status: string,
  start: string | undefined,
  compare = "",
  enabled = true,
): BuildHistory {
  const [history, setHistory] = useState<BuildHistory>({
    loading: true,
    failed: false,
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let loaded: RunInfo[] | undefined;

    async function fetchRuns(from: string | undefined) {
      const params = new URLSearchParams({ limit: String(limit) });
      if (compare) params.set("compare", compare);
      else if (search) params.set("search", search);
      if (status) params.set("status", status);
      if (from) params.set("start", from);
      const res = await fetch(
        `${jobPath}multi-pipeline-graph/runs?${params.toString()}`,
        { signal: controller.signal },
      );
      if (!res.ok) {
        throw new Error(`Loading the builds failed: ${res.status}`);
      }
      const { data } = (await res.json()) as { data: RunInfo[] };
      return { runs: data, next: res.headers.get("X-Next-Build") ?? undefined };
    }

    // A request only looks through so many builds, so when few match it takes several
    async function findRuns(): Promise<RunInfo[]> {
      let { runs, next } = await fetchRuns(start);
      while (next && runs.length < limit && !controller.signal.aborted) {
        if (runs.length > 0) {
          setHistory({ runs, loading: true, failed: false });
        }
        const more = await fetchRuns(next);
        runs = [...runs, ...more.runs];
        next = more.next;
      }
      return runs.slice(0, limit);
    }

    // Only the newest builds change, so those found further back are kept
    async function refreshRuns(previous: RunInfo[]): Promise<RunInfo[]> {
      const { runs, next } = await fetchRuns(start);
      const older = next
        ? previous.filter((run) => Number(run.id) <= Number(next))
        : [];
      const refreshed = [...runs, ...older].slice(0, limit);
      return JSON.stringify(refreshed) === JSON.stringify(previous)
        ? previous
        : refreshed;
    }

    async function load() {
      let poll = true;
      try {
        const runs = await (loaded ? refreshRuns(loaded) : findRuns());
        if (controller.signal.aborted) {
          return;
        }
        loaded = runs;
        // Builds that have finished don't change, and new ones only show up among the latest
        poll = !start || runs.some((run) => run.building);
        setHistory((previous) =>
          previous.runs === runs && !previous.loading && !previous.failed
            ? previous
            : { runs, loading: false, failed: false },
        );
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        console.error(err);
        setHistory(({ runs }) => ({ runs, loading: false, failed: true }));
      }
      if (poll) {
        timeout = setTimeout(load, POLL_MILLIS);
      }
    }

    setHistory(({ runs }) => ({ runs, loading: true, failed: false }));
    load();

    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, [jobPath, limit, search, status, start, compare, enabled]);

  return history;
}
