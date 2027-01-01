import { createSignal, For, Show } from "solid-js";
import { objectEntries } from "../helpers";
import { metricKeys, metrics } from "../parsedData";
import {
  changeMetric,
  changeScale,
  changeWeight,
  metric,
  metricsOn,
  Scale,
  scale,
  toggleMetricOn,
  toggleMetricsAreExpanded,
  usedWeights,
  weights,
} from "../state";

function label(key: string) {
  return key === "mean" ? "Mean Score" : metrics[key].label;
}

// Each metric's date range, shown under its name.
function range(key: string) {
  const info = metrics[key];
  if (info.old) return `to ${info.end}, no longer updated`;
  if (info.snapshot) return `${info.start} on (quarterly snapshots)`;
  return `${info.start}–${info.end}`;
}

// map of available scales to human readable strings
const scales: { [k in Scale]: string } = {
  linear: "Linear",
  log: "Log",
};

// A switch for whether the mean uses the metric, then its weight there.
function renderWeight(key: string) {
  return (
    <>
      <input
        class="metricOn"
        type="checkbox"
        checked={metricsOn().has(key)}
        onChange={() => toggleMetricOn(key)}
        title={`Use ${label(key)} in the mean`}
      />
      <label
        class={["weight", { off: !metricsOn().has(key) }]}
        title={`${label(key)} weight for mean`}
      >
        <input
          onInput={(e) => changeWeight(key, e.currentTarget.value)}
          value={weights()[key]}
        />
      </label>{" "}
    </>
  );
}

// Extra metrics stay hidden unless asked for or in use.
const extraInUse = () =>
  metricKeys.some(
    (key) => metrics[key].extra && (metric() === key || usedWeights()[key] > 0),
  );

const Metric = () => {
  const [showExtra, setShowExtra] = createSignal(extraInUse());
  const hasExtra = metricKeys.some((key) => metrics[key].extra);
  const shown = () =>
    metricKeys.filter((key) => !metrics[key].extra || showExtra());
  const metricItem = (key: string, weighted: boolean) => (
    <li>
      <span class="metricRow">
        {weighted ? renderWeight(key) : <span></span>}
        <span
          class={["interactive", "metric", key, { active: metric() === key }]}
          onClick={() => changeMetric(key)}
          title={key === "mean" ? undefined : metrics[key].info}
        >
          {label(key)}
          {key === "mean" ? null : (
            <span class={["range", { old: metrics[key].old }]}>
              {range(key)}
            </span>
          )}
        </span>
      </span>
    </li>
  );
  return (
    <>
      <div class="yAxis">
        <div
          class="yLabel interactive"
          title="Change y axis options"
          onClick={toggleMetricsAreExpanded}
        >
          <span class="yLabelArrow"></span>{" "}
          <span class="yLabelText">
            {scale() === "log" ? "Log " : ""}
            {label(metric())}
          </span>{" "}
          <span class="yLabelArrow"></span>
        </div>
      </div>
      <div class="yOptions">
        <div class="yOptionsBox">
          <h3>Metric</h3>
          <ul class="yMetricsList">
            {metricItem("mean", false)}
            <For each={shown()}>{(key) => metricItem(key, true)}</For>
            <Show when={hasExtra}>
              <li
                class="interactive moreMetrics"
                onClick={() => setShowExtra(!showExtra())}
              >
                {showExtra() ? "Fewer metrics" : "More metrics"}
              </li>
            </Show>
          </ul>
          <h3>Scale</h3>
          <ul class="yScaleList">
            <For each={objectEntries(scales)}>
              {([real, display]) => (
                <li
                  onClick={() => changeScale(real)}
                  class={["interactive", real, { active: scale() === real }]}
                >
                  {display}
                </li>
              )}
            </For>
          </ul>
        </div>
      </div>
    </>
  );
};

export default Metric;
