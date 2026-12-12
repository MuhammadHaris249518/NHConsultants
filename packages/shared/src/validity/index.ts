export type ValidityStatus = "valid" | "expiring" | "invalid";

export interface ValidityResult {
  status: ValidityStatus;
  monthsRemaining?: number;
  daysRemaining?: number;
}

export function passportValidity(expiryIso: string, now = new Date()): ValidityResult {
  const expiry = new Date(expiryIso);
  if (Number.isNaN(expiry.getTime())) {
    return { status: "invalid" };
  }
  const msLeft = expiry.getTime() - now.getTime();
  if (msLeft <= 0) {
    return { status: "invalid", daysRemaining: 0 };
  }
  const days = Math.floor(msLeft / 86_400_000);
  if (days < 183) {
    return { status: "expiring", daysRemaining: days };
  }
  return { status: "valid", daysRemaining: days };
}

export function issuedDocumentValidity(issuedIso: string, now = new Date(), months = 6): ValidityResult {
  const issued = new Date(issuedIso);
  if (Number.isNaN(issued.getTime())) {
    return { status: "invalid" };
  }
  const expiry = new Date(issued);
  expiry.setMonth(expiry.getMonth() + months);
  const msLeft = expiry.getTime() - now.getTime();
  if (msLeft <= 0) {
    return { status: "invalid", daysRemaining: 0 };
  }
  const days = Math.floor(msLeft / 86_400_000);
  if (days < 30) {
    return { status: "expiring", daysRemaining: days };
  }
  return { status: "valid", daysRemaining: days };
}
