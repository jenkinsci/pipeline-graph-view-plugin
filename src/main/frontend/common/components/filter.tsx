import { useFilter } from "../../pipeline-console-view/pipeline-console/main/providers/filter-provider.tsx";
import { Result } from "../../pipeline-graph-view/pipeline-graph/main/PipelineGraphModel.tsx";
import FilterDropdown from "./filter-dropdown.tsx";

export default function Filter({ disabled }: FilterProps) {
  const {
    visibleStatuses,
    toggleStatus,
    resetStatuses,
    allVisible,
    showHiddenSteps,
    setShowHiddenSteps,
  } = useFilter();

  const statuses = [
    {
      key: "running",
      text: "Running",
      status: Result.running,
    },
    {
      key: "queued",
      text: "Queued",
      status: Result.queued,
    },
    {
      key: "paused",
      text: "Paused",
      status: Result.paused,
    },
    {
      key: "success",
      text: "Successful",
      status: Result.success,
    },
    {
      key: "failure",
      text: "Failed",
      status: Result.failure,
    },
    {
      key: "unstable",
      text: "Unstable",
      status: Result.unstable,
    },
    {
      key: "aborted",
      text: "Aborted",
      status: Result.aborted,
    },
    {
      key: "skipped",
      text: "Skipped",
      status: Result.skipped,
    },
    {
      key: "not_built",
      text: "Not built",
      status: Result.not_built,
    },
  ];

  return (
    <FilterDropdown
      items={statuses.map(({ text, status }) => ({
        text,
        status,
        selected: visibleStatuses.includes(status),
      }))}
      filtering={!allVisible}
      onToggle={toggleStatus}
      onReset={resetStatuses}
      disabled={disabled}
    >
      <div className="jenkins-dropdown__separator" />

      <button
        className="jenkins-dropdown__item"
        onClick={() => setShowHiddenSteps(!showHiddenSteps)}
      >
        <div className="jenkins-dropdown__item__icon">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
            <path
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="32"
              d="M255.66 112c-77.94 0-157.89 45.11-220.83 135.33a16 16 0 00-.27 17.77C82.92 340.8 161.8 400 255.66 400c92.84 0 173.34-59.38 221.79-135.25a16.14 16.14 0 000-17.47C428.89 172.28 347.8 112 255.66 112z"
            />
            <circle
              cx="256"
              cy="256"
              r="80"
              fill="none"
              stroke="currentColor"
              strokeMiterlimit="10"
              strokeWidth="32"
            />
            {!showHiddenSteps && (
              <line
                x1="64"
                y1="64"
                x2="448"
                y2="448"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="32"
              />
            )}
          </svg>
        </div>
        {showHiddenSteps ? "Hide hidden steps" : "Show hidden steps"}
      </button>
    </FilterDropdown>
  );
}

interface FilterProps {
  disabled?: boolean;
}
