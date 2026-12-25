import { categoryXAxis } from "./categoryAxis.js";

const INTEGER_COUNT_INCRS = [
  1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000,
  100000, 200000, 500000, 1000000, 2000000, 5000000, 10000000,
];

/**
 * Configures a count-based Y axis that only selects integer tick steps
 * and formats integer tick labels (preventing fractional ticks on small counts).
 * @returns {{
 *   scale: string,
 *   incrs: number[],
 *   values: (u: unknown, splits: number[]) => string[]
 * }}
 */
function integerCountYAxis() {
  return {
    scale: "y",
    incrs: INTEGER_COUNT_INCRS,
    values: (_u, splits) =>
      splits.map((val) => (Number.isInteger(val) ? String(val) : "")),
  };
}

/**
 * Reads a CSS custom property from `:root` in an SSR-safe way.
 * Falls back to the provided CSS color when running outside a browser
 * or when stylesheets are not loaded (e.g. unit tests).
 * @param {string} name
 * @param {string} fallback
 * @returns {string}
 */
function readToken(name, fallback) {
  if (
    typeof document === "undefined" ||
    typeof getComputedStyle === "undefined"
  ) {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

/**
 * Converts a hex (#rrggbb) or rgb(r, g, b) color into an rgba() string.
 * @param {string} color
 * @param {number} alpha
 * @param {string} fallback
 * @returns {string}
 */
function toTranslucent(color, alpha, fallback) {
  const trimmed = color.trim();
  if (trimmed.startsWith("#") && trimmed.length === 7) {
    const r = Number.parseInt(trimmed.slice(1, 3), 16);
    const g = Number.parseInt(trimmed.slice(3, 5), 16);
    const b = Number.parseInt(trimmed.slice(5, 7), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  const rgbMatch = trimmed.match(
    /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i,
  );
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
  }
  return fallback;
}

/**
 * Dynamically loads the uPlot script if not already present on window.
 * @returns {Promise<void>}
 */
export async function loadUPlot() {
  if (typeof window === "undefined" || typeof window.uPlot !== "undefined") {
    return;
  }
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/js/lib/uPlot.min.js";
    s.onload = () => resolve();
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

/**
 * Creates a uPlot bar chart in container.
 * @param {HTMLElement} container
 * @param {string[]} labels
 * @param {number[]} values
 * @param {string} color
 * @returns {any}
 */
export function createBarChart(container, labels, values, color) {
  if (
    !container ||
    typeof uPlot === "undefined" ||
    !labels.length ||
    !values.length
  ) {
    return null;
  }

  const xValues = labels.map((_, index) => index + 1);
  /** @type {Record<number, string>} */
  const labelMap = {};
  labels.forEach((label, index) => {
    labelMap[index + 1] = label;
  });

  const n = labels.length;

  return new uPlot(
    {
      width: container.clientWidth || 600,
      height: 350,
      series: [
        {},
        {
          label: "Citas",
          stroke: color,
          fill: color,
          width: 1,
          paths: uPlot.paths.bars({
            size: [0.6, 60],
            align: 0,
            gap: 4,
            radius: 0.1,
          }),
        },
      ],
      axes: [categoryXAxis(labelMap), integerCountYAxis()],
      scales: {
        x: {
          auto: false,
          range: [0.5, n + 0.5],
        },
        y: {
          auto: true,
          range: (
            /** @type {any} */ _u,
            /** @type {any} */ _min,
            /** @type {any} */ max,
          ) => [0, Math.max(1, Math.ceil(max ?? 0))],
        },
      },
      legend: { show: false },
    },
    [xValues, values],
    container,
  );
}

/**
 * Creates the monthly appointments line chart (linear segments avoid spline
 * overshoot below zero on sparse discrete integer counts).
 * @param {HTMLElement} container
 * @param {Array<{ monthName: string, appointmentCount: number }> | undefined} monthlyStats
 * @returns {any}
 */
export function createMonthlyLineChart(container, monthlyStats) {
  if (!container || typeof uPlot === "undefined" || !monthlyStats?.length) {
    return null;
  }

  const labels = monthlyStats.map((entry) => entry.monthName);
  const values = monthlyStats.map((entry) => entry.appointmentCount);

  if (!labels.length || !values.length) return null;

  const xValues = labels.map((_, index) => index + 1);
  /** @type {Record<number, string>} */
  const labelMap = {};
  labels.forEach((label, index) => {
    labelMap[index + 1] = label;
  });

  const xRangeMax = Math.max(1, labels.length);

  return new uPlot(
    {
      width: container.clientWidth || 600,
      height: 350,
      series: [
        {},
        {
          label: "Citas",
          stroke: readToken("--color-info-dark", "rgb(14, 116, 144)"),
          width: 3,
          fill: toTranslucent(
            readToken("--color-primario", "rgb(74, 144, 226)"),
            0.14,
            "rgba(74, 144, 226, 0.14)",
          ),
        },
      ],
      axes: [categoryXAxis(labelMap), integerCountYAxis()],
      scales: {
        x: {
          auto: false,
          range: [1, xRangeMax],
        },
        y: {
          auto: true,
          range: (
            /** @type {any} */ _u,
            /** @type {any} */ _min,
            /** @type {any} */ max,
          ) => [0, Math.max(1, Math.ceil(max ?? 0))],
        },
      },
      legend: { show: false },
    },
    [xValues, values],
    container,
  );
}

/**
 * Creates the appointments by status bar chart.
 * @param {HTMLElement} container
 * @param {Array<{ status: string, count: number }> | undefined} statusBreakdown
 * @param {(status: string) => string} getStatusLabel
 * @returns {any}
 */
export function createStatusChart(container, statusBreakdown, getStatusLabel) {
  if (!statusBreakdown?.length) return null;
  const labels = statusBreakdown.map((entry) => getStatusLabel(entry.status));
  const values = statusBreakdown.map((entry) => entry.count);
  return createBarChart(
    container,
    labels,
    values,
    readToken("--color-primario-dark", "rgb(43, 108, 176)"),
  );
}

/**
 * Creates the appointments by dentist bar chart.
 * @param {HTMLElement} container
 * @param {Array<{ dentistName: string, count: number }> | undefined} dentistBreakdown
 * @returns {any}
 */
export function createDentistChart(container, dentistBreakdown) {
  if (!dentistBreakdown?.length) return null;
  const labels = dentistBreakdown.map((entry) => entry.dentistName);
  const values = dentistBreakdown.map((entry) => entry.count);
  return createBarChart(
    container,
    labels,
    values,
    readToken("--color-info-dark", "rgb(14, 116, 144)"),
  );
}
