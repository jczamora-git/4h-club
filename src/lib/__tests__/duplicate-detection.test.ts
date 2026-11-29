import test from "node:test";
import assert from "node:assert/strict";
import {
  findBestDuplicateMatch,
  normalizePhone,
  type ExistingMemberCandidate,
} from "../duplicate-detection";

const BASE_EXISTING: ExistingMemberCandidate[] = [
  {
    id: 1,
    membershipNumber: "4H-20261128001",
    fullName: "Maria Clara Santos",
    birthDate: "2004-05-15",
    email: "maria.santos@example.com",
    contactNumber: "+63 917 123 4567",
    province: "Laguna",
    municipality: "Los Banos",
    barangay: "Batong Malake",
    chapterId: 1,
    approvalStatus: "approved",
    isRevoked: false,
    isArchived: false,
  },
];

test("normalizePhone normalizes Philippine mobile formats", () => {
  assert.equal(normalizePhone("+63 917 123 4567"), "09171234567");
  assert.equal(normalizePhone("0917-123-4567"), "09171234567");
  assert.equal(normalizePhone("9171234567"), "09171234567");
});

test("exact duplicate is detected when email and identity match", () => {
  const res = findBestDuplicateMatch(
    {
      fullName: "Santos, Maria Clara",
      birthDate: "2004-05-15",
      email: "MARIA.SANTOS@example.com",
      contactNumber: "09171234567",
      province: "Laguna",
      municipality: "Los Banos",
      barangay: "Batong Malake",
    },
    BASE_EXISTING
  );
  assert.equal(res.outcome, "exact_duplicate");
  assert.equal(res.matchedMemberId, 1);
});

test("similar name with matching birth date produces possible_duplicate flag", () => {
  const res = findBestDuplicateMatch(
    {
      fullName: "Maria C. Santos",
      birthDate: "2004-05-15",
      email: "mariac.new@example.com",
      contactNumber: "09998887777",
      province: "Cavite",
      municipality: "Silang",
      barangay: "Poblacion",
    },
    BASE_EXISTING
  );
  assert.equal(res.outcome, "possible_duplicate");
  assert.equal(res.matchedMemberId, 1);
});

test("same name with different birth date and different location is unique", () => {
  const res = findBestDuplicateMatch(
    {
      fullName: "Maria Clara Santos",
      birthDate: "2001-11-02",
      email: "other.maria@example.com",
      contactNumber: "09182223333",
      province: "Batangas",
      municipality: "Lipa",
      barangay: "Sabang",
    },
    BASE_EXISTING
  );
  assert.equal(res.outcome, "unique");
});

test("shared family phone number alone is not treated as duplicate", () => {
  const res = findBestDuplicateMatch(
    {
      fullName: "Jose Rizalino Santos",
      birthDate: "2006-08-20",
      email: "jose.santos@example.com",
      contactNumber: "09171234567",
      province: "Laguna",
      municipality: "Los Banos",
      barangay: "Batong Malake",
    },
    BASE_EXISTING
  );
  assert.equal(res.outcome, "unique");
});

test("archived and revoked records are ignored during duplicate checks", () => {
  const archivedOnly: ExistingMemberCandidate[] = [
    { ...BASE_EXISTING[0], isArchived: true, isRevoked: true },
  ];
  const res = findBestDuplicateMatch(
    {
      fullName: "Maria Clara Santos",
      birthDate: "2004-05-15",
      email: "maria.santos@example.com",
      contactNumber: "09171234567",
      province: "Laguna",
      municipality: "Los Banos",
      barangay: "Batong Malake",
    },
    archivedOnly
  );
  assert.equal(res.outcome, "unique");
});
