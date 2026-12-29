import { For } from "solid-js";
import { objectEntries } from "../helpers";
import { CoreMetrics, Metrics } from "../parsedData";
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

type MetricItem = {
  info?: string;
  label: string;
};

// map of available metrics to human readable strings
const items: { [k in keyof Metrics]: MetricItem } = {
  mean: { label: "Mean Score" },
  issues: { label: "GH Issues" },
  pulls: {
    label: "GH Pull Requests",
    info: "Might exclude by default because bots",
  },
  stars: { label: "GH Stars" },
  soQuestions: {
    label: "SO Questions",
    info: "Excluded by default because incomplete",
  },
};

// map of available scales to human readable strings
const scales: { [k in Scale]: string } = {
  linear: "Linear",
  log: "Log",
};

function renderWeight(key: keyof Metrics) {
  if (key !== "mean") {
    return (
      <>
        <label class="weight" title={`${items[key].label} weight for mean`}>
          <input
            onInput={(e) => changeWeight(key, e.currentTarget.value)}
            value={weights()[key as keyof CoreMetrics]}
          />
        </label>
        {" "}
      </>
    );
  } else {
    return <span></span>;
  }
}

const Metric = () => (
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
          {items[metric()].label}
        </span>{" "}
        <span class="yLabelArrow"></span>
      </div>
    </div>
    <div class="yOptions">
      <div class="yOptionsBox">
        <h3>Metric</h3>
        <ul class="yMetricsList">
          <For each={objectEntries(items)}>
            {([real, display]) => (
              <li>
                <span class="metricRow">
                  {renderWeight(real)}
                  <span
                    class={[
                      "interactive",
                      "metric",
                      real,
                      { active: metric() === real },
                    ]}
                    onClick={() => changeMetric(real)}
                    title={display.info}
                  >
                    {display.label}
                  </span>
                </span>
              </li>
            )}
          </For>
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

export default Metric;
