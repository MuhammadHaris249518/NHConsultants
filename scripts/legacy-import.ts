import fs from "node:fs";
import path from "node:path";
import { DEFAULT_APPLICATION_STATUSES } from "@nhec/shared";

const sourceDir = path.resolve("docs/inputs");
const placeholder = path.join(sourceDir, "LEGACY_2026_STUDENTS_PLACEHOLDER.txt");

export function mapLegacyStatus(raw: string): { status: string; needsReview: boolean } {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return { status: "Not Yet Applied", needsReview: true };
  if (normalized.includes("accept")) return { status: "Acceptance Letter Received", needsReview: false };
  if (normalized.includes("reject")) return { status: "Rejected", needsReview: true };
  if (normalized.includes("interview")) return { status: "Interview Scheduled", needsReview: false };
  if (normalized.includes("academic")) return { status: "Under Academic Review", needsReview: false };
  if (normalized.includes("fee")) return { status: "Application Fee Paid", needsReview: false };
  if (normalized.includes("pending")) return { status: "Pending", needsReview: false };
  if (normalized.includes("not applied")) return { status: "Not Yet Applied", needsReview: false };
  return { status: "Pending", needsReview: true };
}

export function isKnownStatus(status: string): boolean {
  return (DEFAULT_APPLICATION_STATUSES as readonly string[]).includes(status);
}

if (fs.existsSync(placeholder)) {
  process.stdout.write(
    `Legacy import skipped: source Word table is missing. Placeholder: ${placeholder}\n`,
  );
}
