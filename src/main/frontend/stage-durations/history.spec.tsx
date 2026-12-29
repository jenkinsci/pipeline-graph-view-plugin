/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import StageDurations from "./stage-durations.tsx";

vi.mock("../common/tree-api.ts", () => ({
  default: () => ({ loading: true, run: { stages: [] } }),
}));

const job = "/jenkins/job/example/";
function page(numbers: number[], next?: string) {
  return Response.json(
    {
      data: numbers.map((id) => ({
        id: String(id),
        displayName: "#" + id,
        result: "success",
        timestamp: 0,
        duration: 1000,
        building: false,
        changesCount: 0,
      })),
    },
    { headers: next ? { "X-Next-Build": next } : {} },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("pages from the first hidden build and resets when the result changes", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(page([31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 17]))
    .mockResolvedValueOnce(page([17, 16]))
    .mockResolvedValueOnce(page([], "8"))
    .mockResolvedValueOnce(page([6]));
  vi.stubGlobal("fetch", request);
  render(<StageDurations jobPath={job} />);
  await screen.findByText("#31");
  expect(screen.queryByText("#17")).toBeNull();
  const older = screen.getByRole("button", { name: "Older builds" });
  const newer = screen.getByRole("button", { name: "Newer builds" });
  fireEvent.click(older);
  await screen.findByText("#17");
  expect(request).toHaveBeenLastCalledWith(
    job + "multi-pipeline-graph/runs?start=17&limit=20",
  );
  expect(newer).toBeEnabled();
  fireEvent.change(screen.getByLabelText("All build statuses"), {
    target: { value: "failure" },
  });
  await waitFor(() => expect(older).toBeEnabled());
  expect(newer).toBeDisabled();
  expect(request).toHaveBeenLastCalledWith(
    job + "multi-pipeline-graph/runs?status=failure&limit=20",
  );
  fireEvent.click(older);
  await screen.findByText("#6");
  expect(request).toHaveBeenLastCalledWith(
    job + "multi-pipeline-graph/runs?status=failure&start=8&limit=20",
  );
  expect(older).toBeDisabled();
  request.mockResolvedValueOnce(page([30]));
  fireEvent.click(newer);
  await screen.findByText("#30");
  expect(newer).toBeDisabled();
});

it("finds an exact number and ignores a late response from the previous page", async () => {
  let finish!: (page: Response) => void;
  const request = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(page([42]))
    .mockResolvedValueOnce(page([90]));
  vi.stubGlobal("fetch", request);
  render(<StageDurations jobPath={job} />);
  const field = screen.getByLabelText("Build number");
  fireEvent.change(field, { target: { value: "#42" } });
  fireEvent.click(screen.getByRole("button", { name: "Find build" }));
  await screen.findByText("#42");
  expect(request).toHaveBeenLastCalledWith(
    job + "multi-pipeline-graph/runs?number=42&limit=20",
  );
  finish(page([95]));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.queryByText("#95")).toBeNull();
  fireEvent.change(field, { target: { value: "" } });
  await screen.findByText("#90");
});
