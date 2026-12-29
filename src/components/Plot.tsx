import {
  CategoryScale,
  Chart,
  ChartDataset,
  LinearScale,
  LineController,
  LineElement,
  LogarithmicScale,
  PointElement,
  Scale as ChartScale,
  Tooltip,
} from "chart.js";
import { createEffect } from "solid-js";
import { trimTrailingFloat } from "../helpers";
import { colors, dates, entries, Metrics } from "../parsedData";
import {
  highlighted,
  metric,
  Scale,
  scale,
  selectedLangs,
  weights,
} from "../state";

// Chart.js 2's log scale, which plots zeros along the bottom with a 0 tick
// below the smallest decade, and ticks at each whole multiple in a decade.
class ZeroLogScale extends LogarithmicScale {
  static id = "zeroLogarithmic";
  minNotZero = 1;
  offset = 0;
  startValue = 0;
  valueRange = 1;

  parse(raw: unknown, index: number) {
    const value = super.parse(raw, index);
    return value === undefined ? 0 : value;
  }

  determineDataLimits() {
    const { min, max } = this.getMinMax(true);
    const positives = this.getMatchingVisibleMetas().flatMap((meta) =>
      meta._parsed.map((point: any) => point.y).filter((y) => y > 0),
    );
    this.min = Number.isFinite(min) ? Math.max(0, min) : 0;
    this.max = Number.isFinite(max) ? max : 0;
    if (this.min === this.max) {
      const exp = Math.floor(Math.log10(this.min));
      this.min = this.min ? 10 ** (exp - 1) : 1;
      this.max = this.max ? 10 ** (exp + 1) : 10;
    }
    this.minNotZero = positives.length ? Math.min(...positives) : this.min;
  }

  buildTicks() {
    const ticks = [];
    let exp: number;
    let significand: number;
    let tickVal = 10 ** Math.floor(Math.log10(this.min));
    const endExp = Math.floor(Math.log10(this.max));
    const endSignificand = Math.ceil(this.max / 10 ** endExp);
    if (tickVal === 0) {
      exp = Math.floor(Math.log10(this.minNotZero));
      significand = Math.floor(this.minNotZero / 10 ** exp);
      ticks.push(tickVal);
      tickVal = significand * 10 ** exp;
    } else {
      exp = Math.floor(Math.log10(tickVal));
      significand = Math.floor(tickVal / 10 ** exp);
    }
    let precision = exp < 0 ? 10 ** -exp : 1;
    do {
      ticks.push(tickVal);
      ++significand;
      if (significand === 10) {
        significand = 1;
        ++exp;
        precision = exp >= 0 ? 1 : precision;
      }
      tickVal = Math.round(significand * 10 ** exp * precision) / precision;
    } while (exp < endExp || (exp === endExp && significand < endSignificand));
    ticks.push(tickVal);
    this.min = ticks[0];
    this.max = tickVal;
    return ticks.map((value) => ({ value }));
  }

  configure() {
    ChartScale.prototype.configure.call(this);
    let start = this.min;
    this.offset = 0;
    if (start === 0) {
      const exp = Math.floor(Math.log10(this.minNotZero));
      start = Math.floor(this.minNotZero / 10 ** exp) * 10 ** exp;
      this.offset = Chart.defaults.font.size! / (this.bottom - this.top);
    }
    this.startValue = Math.log10(start);
    this.valueRange =
      (Math.log10(this.max) - this.startValue) / (1 - this.offset);
  }

  getPixelForValue(value: number) {
    let decimal = 0;
    if (value > this.min && value > 0) {
      decimal = (Math.log10(value) - this.startValue) / this.valueRange;
      decimal += this.offset;
    }
    return this.getPixelForDecimal(decimal);
  }

  getValueForPixel(pixel: number) {
    const decimal = this.getDecimalForPixel(pixel);
    return decimal === 0 && this.min === 0
      ? 0
      : 10 ** (this.startValue + (decimal - this.offset) * this.valueRange);
  }
}

Chart.register(
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  ZeroLogScale,
);

type Dataset = ChartDataset<"line", number[]>;

function makeDataset(name: string, metric: keyof Metrics): Dataset {
  const borderColor = colors[name];

  return {
    borderColor,
    cubicInterpolationMode: "monotone",
    data: entries[name].map((entry) => entry[metric]),
    fill: false,
    hoverBorderColor: borderColor,
    hoverBorderWidth: 6,
    pointHoverBackgroundColor: borderColor,
    label: name,
    pointBackgroundColor: borderColor,
  };
}

function chartJsScale(scale: Scale) {
  return scale === "log" ? ("zeroLogarithmic" as "logarithmic") : "linear";
}

// Chart.js 2 defaults that differ in Chart.js 4, kept for the same look.
const gridColor = "rgba(0, 0, 0, 0.1)";
const zeroLineColor = "rgba(0, 0, 0, 0.25)";
Chart.defaults.scale.grid.tickLength = 10;
Chart.defaults.scale.ticks.padding = 0;

function createChart(canvas: HTMLCanvasElement) {
  return new Chart<"line", number[], string>(canvas, {
    data: {
      datasets: [],
      labels: dates,
    },
    options: {
      animation: {
        duration: 300,
      },
      transitions: {
        active: { animation: { duration: 200 } },
      },
      hover: {
        mode: "dataset",
      },
      // Chart.js 2 didn't pad for line widths, which shifted on highlight.
      layout: { autoPadding: false },
      maintainAspectRatio: false,
      responsive: true,
      scales: {
        x: {
          ticks: {
            // Chart.js 2 kept every tick here, since most labels are empty.
            autoSkip: false,
            callback: (_value, index) => {
              const date = dates[index];
              return date.includes("Q1") ? date.replace("Q1", "") : "";
            },
            color: "white",
          },
          // Chart.js 2 sized the axes a bit differently.
          afterFit: (axis) => {
            axis.height -= 4;
          },
        },
        y: {
          grid: {
            color: (context) =>
              context.tick?.value === 0 ? zeroLineColor : gridColor,
          },
          afterFit: (axis) => {
            axis.width += 6;
          },
          suggestedMin: 0,
          ticks: {
            autoSkip: false,
            callback: (value) => `${trimTrailingFloat(Number(value))}%`,
            color: "white",
          },
        },
      },
      plugins: {
        tooltip: {
          bodyFont: { size: 18 },
          callbacks: {
            label: (item) =>
              `${item.dataset.label}: ${item.parsed.y!.toFixed(2)}%`,
            // I can't figure out how to remove the white border, but black
            // here softens it some.
            labelColor: (item) => ({
              borderColor: "black",
              backgroundColor: item.dataset.borderColor as string,
            }),
          },
          // mode: 'x',  // Would need to highlight current and refine.
          position: "nearest",
          titleFont: { size: 18, weight: "normal" },
        },
      },
    },
    type: "line",
  });
}

const Plot = () => {
  let canvas!: HTMLCanvasElement;
  let chart: ReturnType<typeof createChart> | undefined;
  const getChart = () => (chart ??= createChart(canvas));

  // react to changes in the selections or metric
  createEffect(
    () => ({ metric: metric(), weights: weights(), selected: selectedLangs() }),
    (next, prev) => {
      const chart = getChart();
      // reset the data when metrics change
      if (
        prev &&
        (next.metric !== prev.metric || next.weights !== prev.weights)
      ) {
        chart.data.datasets = [];
      }
      // set of currently rendered sets
      const available = new Set<string>();
      // filter out old data
      chart.data.datasets = chart.data.datasets.filter((e) => {
        available.add(e.label || "");
        return next.selected.has(e.label || "");
      });
      // add missing data
      for (const name of next.selected) {
        if (!available.has(name)) {
          chart.data.datasets.push(makeDataset(name, next.metric));
        }
      }
      chart.update();
    },
  );

  createEffect(scale, (scale) => {
    const chart = getChart();
    chart.options.scales!.y!.type = chartJsScale(scale);
    chart.update();
  });

  // update highlighted element
  createEffect(highlighted, (highlighted) => {
    const chart = getChart();
    for (const lang of chart.data.datasets) {
      lang.borderWidth = lang.label === highlighted ? 9 : 3;
    }
    chart.update();
  });

  return (
    <div class="plot">
      <div class="plotBox">
        <canvas ref={canvas}></canvas>
      </div>
      <div class="xAxis">
        <div class="xLabel interactive"></div>
      </div>
    </div>
  );
};

export default Plot;
