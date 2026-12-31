import { createSignal, For, Show } from "solid-js";
import { objectEntries } from "../helpers";
import { metricKeys, metrics, parseWeights } from "../parsedData";
import {
  changeMetric,
  changeScale,
  changeWeight,
  metric,
  Scale,
  scale,
  toggleMetricsAreExpanded,
  weights,
} from "../state";

function label(key: string) {
  return key === "mean" ? "Mean Score" : metrics[key].label;
}

// Each metric's date range, shown under its name.
function range(key: string) {
  const info = metrics[key];
  return info.old
    ? `to ${info.end}, no longer updated`
    : `${info.start}–${info.end}`;
}

// map of available scales to human readable strings
const scales: { [k in Scale]: string } = {
  linear: "Linear",
  log: "Log",
};

function renderWeight(key: string) {
  return (
    <>
      <label class="weight" title={`${label(key)} weight for mean`}>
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
    (key) =>
      metrics[key].extra &&
      (metric() === key || parseWeights(weights())[key] > 0),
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
