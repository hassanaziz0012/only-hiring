// The one-tap reports on a job page. Shared by the buttons (JobReport.tsx) and the Worker (worker/report.ts).
// The keys are stored in job_report.reason; db/schema.sql allows only these.

export const REPORT_REASONS = {
  filled: { label: "Already filled", done: "already filled" },
  not_hiring: { label: "Not really hiring", done: "not really hiring" },
  scam: { label: "Looks like a scam", done: "looking like a scam" },
} as const;

export type ReportReason = keyof typeof REPORT_REASONS;

export const isReportReason = (value: unknown): value is ReportReason =>
  typeof value === "string" && Object.hasOwn(REPORT_REASONS, value);

export const REPORT_PATH = "/api/report";
