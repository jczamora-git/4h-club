export interface DuplicateCandidateInput {
  fullName: string;
  birthDate: string;
  email: string;
  contactNumber: string;
  province: string;
  municipality: string;
  barangay: string;
  chapterId?: number | null;
}

export interface ExistingMemberCandidate extends DuplicateCandidateInput {
  id: number;
  membershipNumber: string | null;
  approvalStatus: string;
  isRevoked: boolean;
  isArchived: boolean;
}

export type DuplicateOutcome = "exact_duplicate" | "possible_duplicate" | "unique";

export interface DuplicateEvaluation {
  outcome: DuplicateOutcome;
  confidenceScore: number;
  matchingFields: string[];
  reason: string;
  matchedMemberId?: number;
}

export function normalizeText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .replace(/[.,'"`-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeEmail(value: string | null | undefined): string {
  if (!value) return "";
  return value.trim().toLowerCase();
}

export function normalizePhone(value: string | null | undefined): string {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) {
    return `0${digits.slice(2)}`;
  }
  if (digits.startsWith("9") && digits.length === 10) {
    return `0${digits}`;
  }
  return digits;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function nameSimilarity(rawA: string, rawB: string): number {
  const a = normalizeText(rawA);
  const b = normalizeText(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;

  // Handle "Last, First" vs "First Last" token reordering
  const sortedA = a.split(" ").filter(Boolean).sort().join(" ");
  const sortedB = b.split(" ").filter(Boolean).sort().join(" ");
  if (sortedA === sortedB) return 0.98;

  const tokensA = new Set(a.split(" ").filter((t) => t.length > 1));
  const tokensB = new Set(b.split(" ").filter((t) => t.length > 1));
  let sharedTokens = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) sharedTokens++;
  }
  const tokenJaccard =
    tokensA.size && tokensB.size
      ? sharedTokens / Math.max(tokensA.size, tokensB.size)
      : 0;

  const distRaw = levenshteinDistance(a, b);
  const simRaw = 1 - distRaw / Math.max(a.length, b.length);

  const distSorted = levenshteinDistance(sortedA, sortedB);
  const simSorted = 1 - distSorted / Math.max(sortedA.length, sortedB.length);

  // If first + last name tokens match (e.g., middle name vs initial/omitted), treat as high similarity
  const tokenBonus = sharedTokens >= 2 && tokenJaccard >= 0.65 ? 0.85 : 0;

  return Math.max(simRaw, simSorted, tokenBonus);
}

export function evaluateDuplicatePair(
  applicant: DuplicateCandidateInput,
  existing: ExistingMemberCandidate
): DuplicateEvaluation {
  const matchingFields: string[] = [];

  const simName = nameSimilarity(applicant.fullName, existing.fullName);
  const exactName = simName >= 0.96;
  const similarName = simName >= 0.78;

  const exactEmail =
    normalizeEmail(applicant.email) !== "" &&
    normalizeEmail(applicant.email) === normalizeEmail(existing.email);

  const exactBirthDate =
    applicant.birthDate.trim() !== "" &&
    applicant.birthDate.trim() === existing.birthDate.trim();

  const exactPhone =
    normalizePhone(applicant.contactNumber) !== "" &&
    normalizePhone(applicant.contactNumber) === normalizePhone(existing.contactNumber);

  const sameProvince =
    normalizeText(applicant.province) !== "" &&
    normalizeText(applicant.province) === normalizeText(existing.province);

  const sameMunicipality =
    normalizeText(applicant.municipality) !== "" &&
    normalizeText(applicant.municipality) === normalizeText(existing.municipality);

  const sameBarangay =
    normalizeText(applicant.barangay) !== "" &&
    normalizeText(applicant.barangay) === normalizeText(existing.barangay);

  const sameLocation = sameProvince && sameMunicipality;

  if (exactName) matchingFields.push("fullName");
  else if (similarName) matchingFields.push("fullName (similar)");
  if (exactBirthDate) matchingFields.push("birthDate");
  if (exactEmail) matchingFields.push("email");
  if (exactPhone) matchingFields.push("contactNumber");
  if (sameLocation) matchingFields.push("location");
  if (sameBarangay) matchingFields.push("barangay");

  // Strong / Exact Confirmed Duplicate rules:
  // 1. Exact email + corroborating personal info (name or birthDate)
  if (exactEmail && (exactName || exactBirthDate || simName >= 0.85)) {
    return {
      outcome: "exact_duplicate",
      confidenceScore: 95,
      matchingFields,
      matchedMemberId: existing.id,
      reason: "Exact email address with matching personal identity details.",
    };
  }

  // 2. Exact name + exact birthDate + additional corroborating field (phone or location)
  if (exactName && exactBirthDate && (exactPhone || sameLocation)) {
    return {
      outcome: "exact_duplicate",
      confidenceScore: 92,
      matchingFields,
      matchedMemberId: existing.id,
      reason: "Identical full name and date of birth with matching contact or location.",
    };
  }

  // 3. Multiple independent personal fields matching (email + phone + location + birthDate)
  const independentMatches = [
    exactName,
    exactEmail,
    exactBirthDate,
    exactPhone,
    sameLocation && sameBarangay,
  ].filter(Boolean).length;

  if (independentMatches >= 4) {
    return {
      outcome: "exact_duplicate",
      confidenceScore: 90,
      matchingFields,
      matchedMemberId: existing.id,
      reason: "Four or more independent personal fields match an existing active member.",
    };
  }

  // Possible Duplicate rules (placed into admin review queue, NOT auto-rejected):
  // 1. Similar name + matching birthDate
  if (similarName && exactBirthDate) {
    return {
      outcome: "possible_duplicate",
      confidenceScore: Math.round(simName * 80),
      matchingFields,
      matchedMemberId: existing.id,
      reason: "Similar name with matching date of birth.",
    };
  }

  // 2. Exact/high-similarity name + matching province & municipality
  if (exactName && sameLocation) {
    return {
      outcome: "possible_duplicate",
      confidenceScore: 76,
      matchingFields,
      matchedMemberId: existing.id,
      reason: "Matching full name and municipality/province.",
    };
  }

  // 3. Small spelling difference + exact email or exact phone + location
  if (simName >= 0.84 && (exactEmail || (exactPhone && sameLocation))) {
    return {
      outcome: "possible_duplicate",
      confidenceScore: 74,
      matchingFields,
      matchedMemberId: existing.id,
      reason: "Close name spelling with corroborating contact or location.",
    };
  }

  // Weak indicators (shared phone alone, similar name alone, or same address alone) -> unique
  return {
    outcome: "unique",
    confidenceScore: 0,
    matchingFields: [],
    reason: "No duplicate indicators found.",
  };
}

export function findBestDuplicateMatch(
  applicant: DuplicateCandidateInput,
  existingMembers: ExistingMemberCandidate[],
  ignoreMemberIds: Set<number> = new Set()
): DuplicateEvaluation {
  let bestPossible: DuplicateEvaluation | null = null;

  for (const existing of existingMembers) {
    if (existing.isArchived || existing.isRevoked) continue;
    if (ignoreMemberIds.has(existing.id)) continue;

    const result = evaluateDuplicatePair(applicant, existing);
    if (result.outcome === "exact_duplicate") {
      return result;
    }
    if (
      result.outcome === "possible_duplicate" &&
      (!bestPossible || result.confidenceScore > bestPossible.confidenceScore)
    ) {
      bestPossible = result;
    }
  }

  return (
    bestPossible ?? {
      outcome: "unique",
      confidenceScore: 0,
      matchingFields: [],
      reason: "No duplicate indicators found.",
    }
  );
}
