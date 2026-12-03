import Tippy, { TippyProps } from "@tippyjs/react";
import { createContext, useContext } from "react";

export const TooltipContainer = createContext<HTMLElement | null>(null);

/**
 * A customized (and customizable) implementation of Tippy tooltips
 */
export default function Tooltip(props: TippyProps) {
  const container = useContext(TooltipContainer);
  if (props.content === undefined) {
    return props.children;
  }

  return (
    <Tippy
      theme="tooltip"
      animation="tooltip"
      duration={250}
      touch={false}
      {...props}
      {...(container && { appendTo: container })}
    >
      {props.children}
    </Tippy>
  );
}
