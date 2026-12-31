/** @vitest-environment jsdom */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import StageDurations from "./stage-durations.tsx";

vi.mock("../common/tree-api.ts", () => ({
  default: () => ({ loading: true, run: { stages: [] } }),
}));

const job = "/jenkins/job/example/";
const POLL_MILLIS = 10_000;

interface Build {
  id: number;
  result: string;
}

let builds: Build[];
let requests: string[];

const range = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, index) => from - index);

/** Answers like the server, looking through 100 builds at a time. */
function respond(url: string): Response {
  const params = new URL(url, "http://localhost").searchParams;
  const limit = Number(params.get("limit"));
  const start = Number(params.get("start") ?? Infinity);
  const statuses = params.get("status")?.split(",");
  const search = params.get("search") ?? "";
  const compare = params.get("compare")?.split(",");
  const candidates = builds.filter(
    ({ id }) => id <= start && (!compare || compare.includes(String(id))),
  );
  const matching = candidates
    .slice(0, 100)
    .filter(
      ({ id, result }) =>
        (!statuses || statuses.includes(result)) && `#${id}`.includes(search),
    )
    .slice(0, limit);
  const next = matching.length < limit ? candidates[100] : undefined;
  return Response.json(
    {
      data: matching.map(({ id, result }) => ({
        id: String(id),
        displayName: `#${id}`,
        result,
        timestamp: 0,
        duration: 1000,
        building: result === "running",
        changesCount: 0,
      })),
    },
    { headers: next ? { "X-Next-Build": String(next.id) } : {} },
  );
}

const answer = async (url: string) => {
  requests.push(url.replace(`${job}multi-pipeline-graph/runs?`, ""));
  return respond(url);
};

const shown = () =>
  Array.from(document.querySelectorAll("thead a")).map((a) => a.textContent);
const names = (ids: number[]) => ids.map((id) => `#${id}`).reverse();
const button = (name: string) => screen.getByRole("button", { name });
const passTime = (millis: number) =>
  act(() => vi.advanceTimersByTimeAsync(millis));

async function open(query = "") {
  window.history.replaceState(null, "", `/${query}`);
  render(<StageDurations jobPath={job} />);
  await passTime(200);
}

async function pickStatuses(...statuses: string[]) {
  fireEvent.click(button("Filter"));
  for (const name of statuses) {
    fireEvent.click(screen.getByText(name));
  }
  await passTime(200);
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  builds = range(40, 1).map((id) => ({ id, result: "success" }));
  requests = [];
  vi.stubGlobal("fetch", vi.fn(answer));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("moving through history", () => {
  it("shows the entire bookmarked selection, ignoring page size", async () => {
    await open("?compare=" + range(12, 1).join(","));
    expect(shown()).toEqual(names(range(12, 1)));
    expect(screen.queryByRole("button", { name: "Older builds" })).toBeNull();
    expect(screen.queryByLabelText("Builds to show")).toBeNull();
    fireEvent.click(button("Remove build #12"));
    await passTime(0);
    expect(shown()).toEqual(names(range(11, 1)));
  });

  it("puts the exact build before more recent substring matches", async () => {
    await open();
    const field = screen.getByRole("combobox", { name: "Search builds" });
    fireEvent.change(field, { target: { value: "#1" } });
    await passTime(200);
    fireEvent.keyDown(field, { key: "Enter" });
    await passTime(0);
    expect(shown()).toEqual(["#1"]);
  });

  it("waits for the exact build before accepting a substring match", async () => {
    builds = [119, 19, 1].map((id) => ({ id, result: "success" }));
    await open("?compare=19");
    const field = screen.getByRole("combobox", { name: "Search builds" });
    let finish!: () => void;
    vi.mocked(fetch).mockImplementation((url) => {
      const params = new URL(String(url), "http://localhost").searchParams;
      if (params.get("compare") !== "1" || params.get("limit") !== "1") {
        return answer(String(url));
      }
      return new Promise((resolve) => {
        finish = () => resolve(respond(String(url)));
      });
    });

    fireEvent.change(field, { target: { value: "#1" } });
    await passTime(200);
    expect(requests).toContain("limit=50&search=%231");
    fireEvent.keyDown(field, { key: "Enter" });
    await passTime(0);
    expect(shown()).toEqual(["#19"]);
    expect(window.location.search).toBe("?compare=19");

    fireEvent.keyDown(field, { key: "ArrowDown" });
    finish();
    await passTime(0);
    expect(screen.getAllByRole("option")[0]).toHaveTextContent(/^#1$/);
    fireEvent.keyDown(field, { key: "Enter" });
    await passTime(0);
    expect(shown()).toEqual(["#1", "#19"]);
  });

  it("does not treat a failed exact lookup as a missing build", async () => {
    await open();
    const field = screen.getByRole("combobox", { name: "Search builds" });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      vi.mocked(fetch).mockImplementation(async (url) => {
        const params = new URL(String(url), "http://localhost").searchParams;
        return params.get("compare") === "1"
          ? new Response("", { status: 503 })
          : answer(String(url));
      });
      fireEvent.change(field, { target: { value: "#1" } });
      await passTime(200);
      fireEvent.keyDown(field, { key: "Enter" });
      await passTime(0);
      expect(shown()).toEqual(names(range(40, 31)));
      expect(screen.getByText("Could not load the builds")).toBeInTheDocument();
    } finally {
      error.mockRestore();
    }
  });

  it("allows substring matches when the exact build is missing", async () => {
    builds = [{ id: 119, result: "success" }];
    await open();
    const field = screen.getByRole("combobox", { name: "Search builds" });
    fireEvent.change(field, { target: { value: "#1" } });
    await passTime(200);
    fireEvent.keyDown(field, { key: "Enter" });
    await passTime(0);
    expect(button("Remove build #119")).toBeInTheDocument();
  });

  it("only compares confirmed suggestions and restores browsing when the last chip is removed", async () => {
    await open();
    const field = screen.getByRole("combobox", { name: "Search builds" });
    fireEvent.change(field, { target: { value: "#19" } });
    await passTime(200);
    expect(shown()).toEqual(names(range(40, 31)));
    fireEvent.keyDown(field, { key: "Enter" });
    await passTime(200);
    expect(shown()).toEqual(["#19"]);
    fireEvent.change(field, { target: { value: "#12," } });
    await passTime(200);
    expect(shown()).toEqual(["#19"]);
    fireEvent.change(field, { target: { value: "#12" } });
    await passTime(200);
    fireEvent.click(screen.getByRole("option"));
    await passTime(0);
    expect(shown()).toEqual(["#12", "#19"]);
    expect(new URLSearchParams(window.location.search).get("compare")).toBe(
      "19,12",
    );
    fireEvent.click(button("Remove build #12"));
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    fireEvent.click(button("Remove build #19"));
    await passTime(0);
    expect(shown()).toEqual(names(range(40, 31)));
  });

  it("orders chips like the build columns without changing the bookmarked selection", async () => {
    await open("?compare=23,9,25,22");
    const chips = screen.getAllByRole("button", { name: /^Remove build/ });
    expect(shown()).toEqual(["#9", "#22", "#23", "#25"]);
    expect(chips.map((chip) => chip.textContent)).toEqual(
      shown().map((name) => `${name} ×`),
    );
    expect(new URLSearchParams(window.location.search).get("compare")).toBe(
      "23,9,25,22",
    );
  });

  it("resets multiple builds to the previous page, size and status filter", async () => {
    builds[5].result = "failure"; // #35
    await open("?builds=25&start=35&status=success&compare=19,12");
    expect(shown()).toEqual(["#12", "#19"]);
    fireEvent.click(button("Reset"));
    await passTime(0);

    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove build/ })).toBeNull();
    expect(screen.getByLabelText("Builds to show")).toHaveValue("25");
    expect(shown()).toEqual(names(range(34, 10)));
    expect(window.location.search).toBe("?builds=25&start=35&status=success");
  });

  it("goes back from the oldest build shown and forward again", async () => {
    await open();
    expect(shown()).toEqual(names(range(40, 31)));
    expect(button("Newer builds")).toBeDisabled();

    fireEvent.click(button("Older builds"));
    await passTime(0);
    expect(shown()).toEqual(names(range(30, 21)));
    expect(window.location.search).toBe("?start=30");

    fireEvent.click(button("Newer builds"));
    await passTime(0);
    expect(shown()).toEqual(names(range(40, 31)));
    expect(window.location.search).toBe("");
  });

  it("stops at the first build", async () => {
    await open("?start=8");

    expect(shown()).toEqual(names(range(8, 1)));
    expect(button("Older builds")).toBeDisabled();
  });

  it("keeps the builds and the focus while others load", async () => {
    await open();
    const select = screen.getByRole("combobox", { name: "Builds to show" });
    select.focus();
    let finish!: () => void;
    vi.mocked(fetch).mockImplementationOnce(
      (url) =>
        new Promise((resolve) => {
          finish = () => resolve(respond(url as string));
        }),
    );

    fireEvent.change(select, { target: { value: "25" } });
    await passTime(0);
    expect(shown()).toEqual(names(range(40, 31).concat(range(30, 21))));
    expect(select).toHaveFocus();

    finish();
    await passTime(0);
    expect(shown()).toEqual(names(range(40, 16)));
    expect(select).toHaveFocus();
  });

  it("only polls builds that can change", async () => {
    await open("?start=20");
    await passTime(POLL_MILLIS * 2);
    expect(requests).toHaveLength(1);

    fireEvent.click(button("Newer builds"));
    await passTime(0);
    builds = [{ id: 41, result: "running" }, ...builds];
    await passTime(POLL_MILLIS);
    expect(shown()).toEqual(names(range(41, 32)));
  });

  it("recovers from a failed request", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("", { status: 503 }));
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load the builds",
    );

    await passTime(POLL_MILLIS);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(shown()).toEqual(names(range(40, 31)));
  });
});

describe("filtering builds", () => {
  it("shows the builds with any of the statuses picked", async () => {
    builds[2].result = "failure";
    builds[7].result = "aborted";
    await open();
    await pickStatuses("Failed", "Aborted");
    expect(shown()).toEqual(["#33", "#38"]);
    expect(window.location.search).toBe("?status=failure%2Caborted");

    fireEvent.click(button("Reset"));
    await passTime(0);
    expect(shown()).toEqual(names(range(40, 31)));
  });

  it("searches once typing pauses", async () => {
    await open("?start=20");
    const search = screen.getByRole("combobox", { name: "Search builds" });
    fireEvent.change(search, { target: { value: "#1" } });
    fireEvent.change(search, { target: { value: "#12" } });
    await passTime(200);

    expect(shown()).toEqual(names(range(20, 11)));
    expect(requests.filter((query) => query.includes("search="))).toEqual([
      "limit=50&search=%2312",
    ]);
    expect(window.location.search).toBe("?start=20");
    fireEvent.keyDown(search, { key: "Enter" });
    await passTime(0);
    expect(shown()).toEqual(["#12"]);
    fireEvent.click(button("Remove build #12"));
    await passTime(0);
    expect(shown()).toEqual(names(range(20, 11)));
  });

  it("keeps the picker in the header and all 25 chips outside it", async () => {
    const controls = document.createElement("div");
    controls.id = "stage-durations-controls";
    document.body.appendChild(controls);
    try {
      await open("?compare=" + range(25, 1).join(","));
      expect(shown()).toEqual(names(range(25, 1)));
      expect(controls).toContainElement(
        screen.getByRole("combobox", { name: "Search builds" }),
      );
      expect(controls.querySelector(".pgv-build-picker")).toBeNull();
      expect(
        screen.getAllByRole("button", { name: /^Remove build/ }),
      ).toHaveLength(25);
      expect(
        document.querySelector(".pgv-build-picker")?.lastElementChild,
      ).toBe(button("Reset"));
      expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
    } finally {
      controls.remove();
    }
  });

  it("keeps the field visible at the selection limit and enables it after removal", async () => {
    await open("?compare=" + range(50, 1).join(","));
    const field = screen.getByRole("combobox", { name: "Search builds" });
    expect(field).toBeDisabled();
    expect(screen.getByText("50 builds selected")).toHaveAttribute(
      "role",
      "status",
    );
    fireEvent.click(button("Remove build #50"));
    expect(field).toBeEnabled();
  });

  it("opens with the search and filter in the address", async () => {
    builds[2].result = "failure";
    await open("?search=38&status=failure");

    expect(shown()).toEqual(["#38"]);
    expect(screen.getByRole("combobox", { name: "Search builds" })).toHaveValue(
      "38",
    );
  });

  it("looks through all of the history for builds that match", async () => {
    builds = range(250, 1).map((id) => ({
      id,
      result: [3, 120, 240].includes(id) ? "failure" : "success",
    }));
    await open("?status=failure");
    await waitFor(() => expect(shown()).toEqual(["#3", "#120", "#240"]));

    // The builds found further back stay as newer ones come in
    builds = [{ id: 251, result: "failure" }, ...builds];
    requests = [];
    await passTime(POLL_MILLIS);
    expect(shown()).toEqual(["#3", "#120", "#240", "#251"]);
    expect(requests).toHaveLength(1);
  });

  it("says when no build matches", async () => {
    await open();
    fireEvent.change(screen.getByRole("combobox", { name: "Search builds" }), {
      target: { value: "nothing" },
    });
    await passTime(200);
    expect(shown()).toEqual(names(range(40, 31)));

    expect(screen.getByText("No builds match")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("ignores builds found for an earlier search", async () => {
    await open();
    let finish!: () => void;
    vi.mocked(fetch).mockImplementationOnce(
      (url) =>
        new Promise((resolve) => {
          finish = () => resolve(respond(url as string));
        }),
    );
    const search = screen.getByRole("combobox", { name: "Search builds" });
    fireEvent.change(search, { target: { value: "#38" } });
    await passTime(200);
    fireEvent.change(search, { target: { value: "#12" } });
    await passTime(200);
    finish();
    await passTime(0);

    expect(screen.getByRole("option", { name: /#12/ })).toBeInTheDocument();
    expect(shown()).toEqual(names(range(40, 31)));
  });
});
