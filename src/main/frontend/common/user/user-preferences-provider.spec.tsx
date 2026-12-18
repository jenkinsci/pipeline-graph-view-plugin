/** * @vitest-environment jsdom */

import { act, renderHook } from "@testing-library/react";
import { ReactNode } from "react";

import {
  UserPreferencesProvider,
  useUserPreferences,
} from "./user-preferences-provider.tsx";

const wrapper = ({ children }: { children: ReactNode }) => (
  <UserPreferencesProvider>{children}</UserPreferencesProvider>
);

describe("expandFailedSteps", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("is on by default", () => {
    const { result } = renderHook(() => useUserPreferences(), { wrapper });

    expect(result.current.expandFailedSteps).toBe(true);
  });

  it("is read from local storage", () => {
    window.localStorage.setItem("pgv-graph-view.expandFailedSteps", "false");

    const { result } = renderHook(() => useUserPreferences(), { wrapper });

    expect(result.current.expandFailedSteps).toBe(false);
  });

  it("is stored in local storage when changed", () => {
    const { result } = renderHook(() => useUserPreferences(), { wrapper });

    act(() => result.current.setExpandFailedSteps(false));

    expect(result.current.expandFailedSteps).toBe(false);
    expect(
      window.localStorage.getItem("pgv-graph-view.expandFailedSteps"),
    ).toBe("false");
  });
});
