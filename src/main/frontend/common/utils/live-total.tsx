import { Since, Total } from "./timings.tsx";

export default function LiveTotal({
  total,
  start,
  paused,
  wholeSeconds,
}: {
  total: number | undefined;
  start: number;
  paused?: boolean;
  /** Show a total under a second as "<1s", so short durations don't look as long as long ones. */
  wholeSeconds?: boolean;
}) {
  if (typeof total === "number") {
    if (wholeSeconds && total < 1_000) {
      return <>{"<1s"}</>;
    }
    return <Total ms={total} />;
  }
  return <Since live since={start} paused={paused} />;
}
