/** @vitest-environment jsdom */
import { render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import StageDurations from "./stage-durations.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("leaves the job page's query string alone when embedded", async () => {
  window.history.replaceState(
    null,
    "",
    "/job/example/?builds=25&filter=abc&stage=Test",
  );
  const request = vi.fn().mockResolvedValue(Response.json({ data: [] }));
  vi.stubGlobal("fetch", request);
  const { unmount } = render(
    <StageDurations jobPath="/job/example/" embedded />,
  );
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      "/job/example/multi-pipeline-graph/runs?limit=20",
    ),
  );
  expect(window.location.search).toBe("?builds=25&filter=abc&stage=Test");
  unmount();
});

it("still reads the selected build count on the standalone page", () => {
  window.history.replaceState(
    null,
    "",
    "/job/example/multi-pipeline-graph/durations?builds=25",
  );
  const request = vi.fn().mockResolvedValue(Response.json({ data: [] }));
  vi.stubGlobal("fetch", request);
  render(<StageDurations jobPath="/job/example/" />);
  expect(request).toHaveBeenCalledWith(
    "/job/example/multi-pipeline-graph/runs?limit=35",
  );
});
