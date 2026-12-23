import { act, render, renderHook, screen } from "@testing-library/react";
import { ReactNode } from "react";

import {
  UserPreferencesProvider,
  useUserPreferences,
} from "./user-preferences-provider.tsx";

describe("UserPreferencesProvider", () => {
  const PreferencesDisplay = () => {
    const { showNames, showDurations, setShowNames } = useUserPreferences();
    return (
      <>
        <div data-testid="showNames">{String(showNames)}</div>
        <div data-testid="showDurations">{String(showDurations)}</div>
        <button onClick={() => setShowNames(!showNames)}>toggle</button>
      </>
    );
  };

  const renderProvider = () =>
    render(
      <UserPreferencesProvider>
        <PreferencesDisplay />
      </UserPreferencesProvider>,
    );

  const setupTemplate = (dataset: Record<string, string>) => {
    const template = document.createElement("template");
    template.dataset.module = "user-preferences";
    Object.entries(dataset).forEach(([key, value]) => {
      template.dataset[key] = value;
    });
    document.body.appendChild(template);
  };

  beforeEach(() => {
    document.body.innerHTML = "";
    window.localStorage.clear();
  });

  it("should hide names and durations when nothing is configured", () => {
    renderProvider();

    expect(screen.getByTestId("showNames")).toHaveTextContent("false");
    expect(screen.getByTestId("showDurations")).toHaveTextContent("false");
  });

  it("should use the server provided preferences as defaults", () => {
    setupTemplate({
      preferenceShowStageNames: "true",
      preferenceShowStageDurations: "true",
    });

    renderProvider();

    expect(screen.getByTestId("showNames")).toHaveTextContent("true");
    expect(screen.getByTestId("showDurations")).toHaveTextContent("true");
  });

  it("should prefer values saved in this browser over server defaults", () => {
    setupTemplate({
      preferenceShowStageNames: "true",
      preferenceShowStageDurations: "true",
    });
    window.localStorage.setItem("pgv-graph-view.stageNames", "false");

    renderProvider();

    expect(screen.getByTestId("showNames")).toHaveTextContent("false");
    expect(screen.getByTestId("showDurations")).toHaveTextContent("true");
  });

  it("should save toggled values in this browser", () => {
    setupTemplate({ preferenceShowStageNames: "false" });

    renderProvider();
    act(() => screen.getByRole("button", { name: "toggle" }).click());

    expect(screen.getByTestId("showNames")).toHaveTextContent("true");
    expect(window.localStorage.getItem("pgv-graph-view.stageNames")).toBe(
      "true",
    );
  });
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <UserPreferencesProvider>{children}</UserPreferencesProvider>
);

describe("expandFailedSteps", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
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
