import "./app.scss";
import "./pipeline-graph/styles/main.scss";
import "../pipeline-console-view/pipeline-console/main/console-log-card.scss";

import { useContext, useState } from "react";

import { I18NContext, LocalizedMessageKey } from "../common/i18n/index.ts";
import { RunStatus } from "../common/RestClient.tsx";
import useRunPoller from "../common/tree-api.ts";
import { UserPreferencesProvider } from "../common/user/user-preferences-provider.tsx";
import Stages from "../pipeline-console-view/pipeline-console/main/components/stages.tsx";
import { NoStageStepsFallback } from "../pipeline-console-view/pipeline-console/main/NoStageStepsFallback.tsx";
import { StageViewPosition } from "../pipeline-console-view/pipeline-console/main/providers/user-preference-provider.tsx";
import {
  LayoutInfo,
  Result,
} from "./pipeline-graph/main/PipelineGraphModel.tsx";

const buildLayout: Partial<LayoutInfo> = {
  graphSpacingTop: 3 + 1 + 32, // spacing for "Stages" button (top+border+a)
  graphSpacingRight: 18, // spacing for expand button
  graphSpacingBottom: 18, // spacing for zoom buttons
  graphSpacingLeft: 18, // align with right spacing
};

export default function App() {
  const rootElement = document.getElementById("graph");
  const currentRunPath = rootElement?.dataset.currentRunPath!;
  const previousRunPath = rootElement?.dataset.previousRunPath;
  const normalizedParentJobPath = rootElement?.dataset.normalizedParentJobPath!;
  const currentRunStartTime = parseInt(
    rootElement?.dataset.currentRunStartTime!,
  );
  const previousRunStartTime = parseInt(
    rootElement?.dataset.previousRunStartTime || "0",
  );
  const consoleOnPage = rootElement?.dataset.consoleOnPage === "true";
  const { run, loading } = useRunPoller({
    currentRunPath,
    previousRunPath,
    currentRunStartTime,
    previousRunStartTime,
  });

  return (
    <RunStages
      run={run}
      loading={loading}
      currentRunPath={currentRunPath}
      normalizedParentJobPath={normalizedParentJobPath}
      consoleOnPage={consoleOnPage}
    />
  );
}

export function RunStages({
  run,
  loading,
  currentRunPath,
  normalizedParentJobPath,
  consoleOnPage = false,
}: {
  run: RunStatus;
  loading: boolean;
  currentRunPath: string;
  normalizedParentJobPath: string;
  /** The page already shows the build's console, so it isn't repeated when there are no stages. */
  consoleOnPage?: boolean;
}) {
  const [autoStageViewHeight, setAutoStageViewHeight] = useState(0);
  const [defaultStageViewHeight, setDefaultStageViewHeight] = useState(0);
  const height = autoStageViewHeight || defaultStageViewHeight;

  const onlyQueuedPlaceholder =
    run.stages.length === 1 &&
    run.stages[0].placeholder === true &&
    (run.stages[0].state === Result.queued || run.complete);
  const hasNoStages =
    !loading && (run.stages.length === 0 || onlyQueuedPlaceholder);

  return (
    <UserPreferencesProvider>
      {hasNoStages && (
        <>
          <div className={"jenkins-card__title"}>
            <a
              href="stages"
              className="jenkins-card__title-link jenkins-card__reveal"
            >
              Stages
              {/* Markup copied from core */}
              <svg
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                viewBox="0 0 512 512"
              >
                <path
                  d="M184 112l144 144-144 144"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="48"
                />
              </svg>
            </a>
          </div>

          <div className={"jenkins-card__content"}>
            {consoleOnPage ? (
              <NoStagesNotice complete={run.complete} />
            ) : (
              <div className={"pgv-console-card"}>
                <NoStageStepsFallback
                  currentRunPath={currentRunPath}
                  tailLogs={false}
                  scrollToTail={() => {}}
                />
              </div>
            )}
          </div>
        </>
      )}

      {run.stages.length > 0 && !onlyQueuedPlaceholder && (
        <div style={{ height: height || undefined, flexGrow: 1 }}>
          <Stages
            layout={buildLayout}
            stages={run.stages}
            currentRunPath={currentRunPath}
            stageViewPosition={StageViewPosition.TOP}
            onRunPage
            normalizedParentJobPath={normalizedParentJobPath}
            setAutoStageViewHeight={setAutoStageViewHeight}
            setDefaultStageViewHeight={setDefaultStageViewHeight}
          />
        </div>
      )}
    </UserPreferencesProvider>
  );
}

function NoStagesNotice({ complete }: { complete: boolean }) {
  const messages = useContext(I18NContext);

  return (
    <div className="jenkins-notice pgv-no-stages-notice">
      {/* Markup copied from ionicons' git-network-outline, the icon of the Stages tab */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        viewBox="0 0 512 512"
      >
        <g
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="32"
        >
          <circle cx="128" cy="96" r="48" />
          <circle cx="256" cy="416" r="48" />
          <path d="M256 256v112" />
          <circle cx="384" cy="96" r="48" />
          <path d="M128 144c0 74.67 68.92 112 128 112M384 144c0 74.67-68.92 112-128 112" />
        </g>
      </svg>
      <div>
        {messages.format(
          complete
            ? LocalizedMessageKey.noStages
            : LocalizedMessageKey.noStagesYet,
        )}
      </div>
    </div>
  );
}
