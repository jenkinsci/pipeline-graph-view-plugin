/** * @vitest-environment jsdom */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { RunStatus } from "../common/RestClient.tsx";
import { RunStages } from "./app.tsx";
import {
  Result,
  StageInfo,
} from "./pipeline-graph/main/PipelineGraphModel.tsx";

vi.mock(
  "../pipeline-console-view/pipeline-console/main/ConsoleLogStream.tsx",
  () => ({
    default: ({ logBuffer }: any) => (
      <div data-testid="console-log-stream">
        {logBuffer.lines.map((line: string, i: number) => (
          <div key={i} data-testid="console-line">
            {line}
          </div>
        ))}
      </div>
    ),
  }),
);

const RUN_PATH = "/jenkins/job/x/1/";
const LINE_COUNT = 50_000;

// An aborted run whose console log is far larger than the stage view's tail size.
const fullLog =
  Array.from({ length: LINE_COUNT }, (_, i) => `log line ${i + 1}`).join("\n") +
  "\nAborted by admin\nFinished: ABORTED\n";

function formDataResponse(text: string, meta: object) {
  const data = new FormData();
  data.set("text", text);
  data.set("meta", JSON.stringify(meta));
  return {
    ok: true,
    formData: async () => data,
    text: async () => text,
  };
}

// Serves the run's console log the way Jenkins does: the progressive endpoint
// honours a negative start, or a positive one with searchNewLineUntil, by
// starting at the next line start, and the legacy endpoint sends the whole log.
const fetchMock = vi.fn(async (input: string) => {
  const url = new URL(input, "http://localhost");
  if (url.pathname === `${RUN_PATH}logText/progressiveHtml`) {
    const requested = Number(url.searchParams.get("start") ?? 0);
    let start = requested;
    if (requested < 0) {
      start =
        fullLog.length <= -requested
          ? 0
          : fullLog.indexOf("\n", fullLog.length + requested) + 1;
    } else if (
      url.searchParams.has("searchNewLineUntil") &&
      start > 0 &&
      fullLog[start - 1] !== "\n"
    ) {
      start = fullLog.indexOf("\n", start) + 1;
    }
    return formDataResponse(fullLog.slice(start), {
      start,
      end: fullLog.length,
      completed: true,
    });
  }
  if (url.pathname === `${RUN_PATH}stages/consoleBuildOutput`) {
    return { ok: true, text: async () => fullLog };
  }
  return { ok: false, statusText: "Not Found" };
});

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockClear();
  window.history.replaceState({}, "", "/");
});

describe("RunStages console fallback", () => {
  it("shows only the tail of a large log for an aborted run, with a button to show more", async () => {
    await act(async () => {
      render(
        <RunStages
          run={{ complete: true, stages: [] }}
          loading={false}
          currentRunPath={RUN_PATH}
          normalizedParentJobPath="/jenkins/job/x/"
        />,
      );
    });

    expect(await screen.findByText("Finished: ABORTED")).toBeInTheDocument();
    expect(screen.getByText("Aborted by admin")).toBeInTheDocument();

    const lines = screen.getAllByTestId("console-line");
    expect(lines.length).toBeLessThan(LINE_COUNT / 2);
    expect(screen.queryByText("log line 1")).not.toBeInTheDocument();
    expect(lines[0].textContent).toMatch(/^log line \d+$/);

    const showMore = screen.getByRole("button", {
      name: /There’s more to see/,
    });
    expect(showMore).toHaveTextContent(/KiB of logs hidden/);

    const requested = fetchMock.mock.calls.map(([input]) => input);
    expect(requested).toContain(
      `${RUN_PATH}logText/progressiveHtml?start=-153600`,
    );
    expect(requested).not.toContain(`${RUN_PATH}stages/consoleBuildOutput`);
  });

  it("doubles the fetched log when the truncation notice is clicked", async () => {
    await act(async () => {
      render(
        <RunStages
          run={{ complete: true, stages: [] }}
          loading={false}
          currentRunPath={RUN_PATH}
          normalizedParentJobPath="/jenkins/job/x/"
        />,
      );
    });
    await screen.findByText("Finished: ABORTED");
    const tailLineCount = screen.getAllByTestId("console-line").length;
    const tailStart = fullLog.indexOf("\n", fullLog.length - 153600) + 1;
    const tailSize = fullLog.length - tailStart;

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /There’s more to see/ }),
      );
    });

    expect(fetchMock.mock.calls.map(([input]) => input)).toContain(
      `${RUN_PATH}logText/progressiveHtml?start=${tailStart - tailSize}&searchNewLineUntil=${tailStart}`,
    );
    const lines = screen.getAllByTestId("console-line");
    expect(lines.length).toBeGreaterThan(tailLineCount);
    expect(lines[0].textContent).toMatch(/^log line \d+$/);
    expect(screen.getByText("Finished: ABORTED")).toBeInTheDocument();
  });

  it("fetches from the start byte of a line permalink so the linked line matches", async () => {
    const startByte = fullLog.indexOf("log line 49990\n");
    window.history.replaceState(
      {},
      "",
      `${RUN_PATH}stages/?start-byte=${startByte}&selected-node=#log--1`,
    );

    await act(async () => {
      render(
        <RunStages
          run={{ complete: true, stages: [] }}
          loading={false}
          currentRunPath={RUN_PATH}
          normalizedParentJobPath="/jenkins/job/x/"
        />,
      );
    });

    expect(await screen.findByText("Finished: ABORTED")).toBeInTheDocument();
    expect(screen.getAllByTestId("console-line")[0]).toHaveTextContent(
      "log line 49990",
    );
    expect(fetchMock.mock.calls.map(([input]) => input)).toContain(
      `${RUN_PATH}logText/progressiveHtml?start=${startByte}`,
    );
  });

  it("fetches from the start byte of a permalink with a legacy line hash", async () => {
    const startByte = fullLog.indexOf("log line 49990\n");
    window.history.replaceState(
      {},
      "",
      `${RUN_PATH}stages/?start-byte=${startByte}&selected-node=#log-1`,
    );

    await act(async () => {
      render(
        <RunStages
          run={{ complete: true, stages: [] }}
          loading={false}
          currentRunPath={RUN_PATH}
          normalizedParentJobPath="/jenkins/job/x/"
        />,
      );
    });

    expect(await screen.findByText("Finished: ABORTED")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([input]) => input)).toContain(
      `${RUN_PATH}logText/progressiveHtml?start=${startByte}`,
    );
  });

  it("ignores the start byte without a log line hash", async () => {
    window.history.replaceState(
      {},
      "",
      `${RUN_PATH}stages/?start-byte=0&selected-node=`,
    );

    await act(async () => {
      render(
        <RunStages
          run={{ complete: true, stages: [] }}
          loading={false}
          currentRunPath={RUN_PATH}
          normalizedParentJobPath="/jenkins/job/x/"
        />,
      );
    });

    expect(await screen.findByText("Finished: ABORTED")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([input]) => input)).toContain(
      `${RUN_PATH}logText/progressiveHtml?start=-153600`,
    );
  });

  it("shows a short log in full without the truncation link", async () => {
    fetchMock.mockImplementationOnce(async () =>
      formDataResponse("Started by user admin\nFinished: ABORTED\n", {
        start: 0,
        end: 41,
        completed: true,
      }),
    );

    await act(async () => {
      render(
        <RunStages
          run={{ complete: true, stages: [] }}
          loading={false}
          currentRunPath={RUN_PATH}
          normalizedParentJobPath="/jenkins/job/x/"
        />,
      );
    });

    expect(await screen.findByText("Finished: ABORTED")).toBeInTheDocument();
    expect(screen.getByText("Started by user admin")).toBeInTheDocument();
    expect(screen.getAllByTestId("console-line")).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: /There’s more to see/ }),
    ).not.toBeInTheDocument();
  });
});

describe("RunStages next to a console", () => {
  const placeholder = (state: Result): StageInfo => ({
    name: "System Generated",
    title: "System Generated",
    state,
    type: "PIPELINE_START",
    children: [],
    id: 2,
    pauseDurationMillis: 0,
    startTimeMillis: 0,
    totalDurationMillis: 0,
    agent: "built-in",
    url: "",
    placeholder: true,
  });

  async function renderNextToConsole(run: RunStatus, loading = false) {
    await act(async () => {
      render(
        <RunStages
          run={run}
          loading={loading}
          currentRunPath={RUN_PATH}
          normalizedParentJobPath="/jenkins/job/x/"
          consoleOnPage
        />,
      );
    });
  }

  it.each([
    ["no stages", []],
    ["only the placeholder stage", [placeholder(Result.success)]],
  ])(
    "says there are no stages for a finished run with %s",
    async (_, stages) => {
      await renderNextToConsole({ complete: true, stages });

      expect(screen.getByText("No stages")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Stages" })).toHaveAttribute(
        "href",
        "stages",
      );
      expect(
        screen.queryByTestId("console-log-stream"),
      ).not.toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("says there are no stages yet while the run is in progress", async () => {
    await renderNextToConsole({
      complete: false,
      stages: [placeholder(Result.queued)],
    });

    expect(screen.getByText("No stages yet")).toBeInTheDocument();
    expect(screen.queryByTestId("console-log-stream")).not.toBeInTheDocument();
  });

  it("shows no notice before the stages have loaded", async () => {
    await renderNextToConsole({ complete: false, stages: [] }, true);

    expect(screen.queryByText(/No stages/)).not.toBeInTheDocument();
  });
});
