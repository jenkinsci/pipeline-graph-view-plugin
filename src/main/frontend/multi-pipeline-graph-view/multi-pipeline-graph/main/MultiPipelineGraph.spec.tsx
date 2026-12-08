import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MultiPipelineGraph } from "./MultiPipelineGraph.tsx";

describe("MultiPipelineGraph", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML =
      '<div id="multiple-pipeline-root" data-current-job-path="/job/example/"></div>';
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      text: vi.fn().mockResolvedValue('{"data":[]}'),
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("should keep polling while mounted and stop once unmounted", async () => {
    const view = render(<MultiPipelineGraph />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/job/example/multi-pipeline-graph/runs",
    );

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    view.unmount();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
