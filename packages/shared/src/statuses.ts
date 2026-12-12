export const DEFAULT_APPLICATION_STATUSES = [
  "Not Yet Applied",
  "Pending",
  "Application Fee Paid",
  "Under Academic Review",
  "Interview Scheduled",
  "Acceptance Letter Received",
  "Rejected",
] as const;

export type ApplicationStatus = typeof DEFAULT_APPLICATION_STATUSES[number];
