import Tippy, { TippyProps } from "@tippyjs/react";
import { createContext, useContext, useEffect, useRef } from "react";
import type { Instance } from "tippy.js";

const defaultAppendTo = () => document.body;

export const TooltipContainer = createContext<HTMLElement | null>(null);

/**
 * A customized (and customizable) implementation of Tippy tooltips
 */
export default function Tooltip(props: TippyProps) {
  const container = useContext(TooltipContainer);
  const instance = useRef<Instance>(null);

  // A tooltip hiding inside a dialog that closes never finishes its transition,
  // so it stays mounted there, and Tippy only re-appends it when the new
  // container doesn't already contain it (document.body contains the dialog).
  useEffect(() => {
    instance.current?.unmount();
  }, [container]);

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
      onCreate={(created) => {
        instance.current = created;
        props.onCreate?.(created);
      }}
      // Tippy merges updated props, so appendTo must always be set or the
      // previous container is kept after the context goes back to null
      appendTo={container ?? props.appendTo ?? defaultAppendTo}
    >
      {props.children}
    </Tippy>
  );
}
