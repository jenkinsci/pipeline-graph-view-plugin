import Tippy from "@tippyjs/react";
import { ReactNode, useState } from "react";

import { Result } from "../../pipeline-graph-view/pipeline-graph/main/PipelineGraphModel.tsx";
import { LocalizedMessageKey, useMessages } from "../i18n/index.ts";
import { classNames } from "../utils/classnames.ts";
import { DefaultDropdownProps } from "./dropdown.tsx";
import StatusIcon from "./status-icon.tsx";
import Tooltip from "./tooltip.tsx";

/** The funnel button of a search bar, which opens a list of statuses to filter by. */
export default function FilterDropdown({
  items,
  filtering,
  onToggle,
  onReset,
  disabled,
  children,
}: FilterDropdownProps) {
  const [visible, setVisible] = useState(false);
  const messages = useMessages();
  const label = messages.format(LocalizedMessageKey.filter);

  const show = () => setVisible(true);
  const hide = () => setVisible(false);

  return (
    <Tooltip content={label}>
      <Tippy
        {...DefaultDropdownProps}
        visible={visible}
        onClickOutside={hide}
        placement="bottom"
        appendTo={document.body}
        offset={[0, -1]}
        content={
          <div className="jenkins-dropdown" data-testid="filter-dropdown">
            <div className="jenkins-dropdown__heading">
              {label}
              {filtering && (
                <button
                  type="button"
                  className="jenkins-search__filter-reset"
                  onClick={onReset}
                >
                  {messages.format(LocalizedMessageKey.filterReset)}
                </button>
              )}
            </div>
            {items.map(({ status, text, selected }) => (
              <button
                key={status}
                type="button"
                className={classNames(
                  "jenkins-dropdown__item",
                  "jenkins-search__filter-item",
                  {
                    "jenkins-search__filter-item--muted":
                      filtering && !selected,
                  },
                )}
                aria-pressed={selected}
                onClick={() => onToggle(status)}
              >
                <div className="jenkins-dropdown__item__icon">
                  <StatusIcon status={status} percentage={0} />
                </div>
                {text}
              </button>
            ))}
            {children}
          </div>
        }
      >
        <button
          className={classNames("jenkins-button", {
            "jenkins-button--tertiary": !filtering,
            "jenkins-!-accent-color": filtering,
          })}
          type="button"
          disabled={disabled}
          onClick={visible ? hide : show}
          aria-label={label}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
            <path
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={filtering ? 42 : 36}
              d="M32 144h448M112 256h288M208 368h96"
            />
          </svg>
        </button>
      </Tippy>
    </Tooltip>
  );
}

interface FilterDropdownProps {
  items: Array<{ status: Result; text: string; selected: boolean }>;
  /** Whether anything is filtered out, so there's something to reset. */
  filtering: boolean;
  onToggle: (status: Result) => void;
  onReset: () => void;
  disabled?: boolean;
  /** Shown below the statuses. */
  children?: ReactNode;
}
