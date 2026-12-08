/** * @vitest-environment jsdom */

import { act, renderHook } from "@testing-library/react";
import { vi } from "vitest";

import { usePolling } from "./use-polling.ts";

type Data = { complete: boolean; raw?: string };

describe("usePolling", () => {
  it("should not post-process a response that arrives after unmount", async () => {
    let resolveUpdate: (value: Data) => void = () => {};
    const update = vi.fn(
      () =>
        new Promise<Data>((resolve) => {
          resolveUpdate = resolve;
        }),
    );
    const postProcess = vi.fn(async (data: Data) => data);

    const { unmount } = renderHook(() =>
      usePolling(update, 1_000, "complete", { complete: false }, postProcess),
    );
    unmount();

    await act(async () => {
      resolveUpdate({ complete: false, raw: "response" });
    });

    expect(update).toHaveBeenCalledTimes(1);
    expect(postProcess).not.toHaveBeenCalled();
  });
});
