// The monthly Reddit hiring reports: /stats/YYYY-MM, its chart, the monthly email and the social post. The figures
// and sentences are written by scripts/monthly-report.mjs into monthly-reports.json.

import data from "./monthly-reports.json";
import { STATS_PATH } from "./stats";

export type MonthlyReport = {
  /** "2026-11". */
  month: string;
  /** "November 2026". */
  title: string;
  /** When the data it was counted from was exported (ISO). */
  generatedAt: string;
  /** Whether the Worker's cron posts it to Telegram and Bluesky. */
  announce: boolean;
  jobs: number;
  headline: { value: string; text: string };
  facts: string[];
  /** The most asked-for roles, for the chart. */
  roles: { label: string; n: number }[];
  allTime: { read: number; hiring: number };
};

/** Newest month first. */
export const MONTHLY_REPORTS: MonthlyReport[] = data;

export const monthlyPath = (month: string) => `${STATS_PATH}/${month}`;
export const monthlyChartPath = (month: string) => `${monthlyPath(month)}/chart.png`;
