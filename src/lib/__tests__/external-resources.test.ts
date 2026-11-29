import test from "node:test";
import assert from "node:assert/strict";
import {
  externalResourceSchema,
  normalizeAndValidateResourceUrl,
} from "../validation";

test("normalizeAndValidateResourceUrl accepts valid HTTPS URLs and rejects unsafe protocols", () => {
  assert.equal(
    normalizeAndValidateResourceUrl("https://da.gov.ph"),
    "https://da.gov.ph/"
  );
  assert.equal(
    normalizeAndValidateResourceUrl("  https://ati.da.gov.ph/ati-main/  "),
    "https://ati.da.gov.ph/ati-main/"
  );
  assert.equal(normalizeAndValidateResourceUrl("javascript:alert(1)"), null);
  assert.equal(normalizeAndValidateResourceUrl("data:text/html,<script>1</script>"), null);
  assert.equal(normalizeAndValidateResourceUrl("http://insecure.example.com"), null);
  assert.equal(normalizeAndValidateResourceUrl("not a url"), null);
});

test("externalResourceSchema validates required fields and rejects unsafe URLs", () => {
  const valid = externalResourceSchema.safeParse({
    title: "Department of Agriculture",
    url: "https://da.gov.ph",
    description: "National agricultural agency.",
    category: "Government Agencies",
    sortOrder: 1,
    isActive: true,
  });
  assert.equal(valid.success, true);

  const unsafe = externalResourceSchema.safeParse({
    title: "XSS Attempt",
    url: "javascript:alert(1)",
  });
  assert.equal(unsafe.success, false);
});
