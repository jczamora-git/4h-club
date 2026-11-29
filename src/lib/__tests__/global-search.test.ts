import test from "node:test";
import assert from "node:assert/strict";
import { runGlobalSearch } from "../global-search";

test("Global search finds Balite chapter, EduKabuhayan program, and protects private/unpublished data", async () => {
  // 1. Searching "Balite" returns 4-H Club Balite
  const baliteRes = await runGlobalSearch({ query: "Balite" });
  assert.ok(baliteRes.total >= 1);
  assert.ok(
    baliteRes.items.some(
      (i) => i.type === "chapter" && i.title.includes("4-H Club Balite")
    )
  );

  // 2. Case-insensitive matching works
  const lowerRes = await runGlobalSearch({ query: "balite" });
  assert.equal(lowerRes.total, baliteRes.total);

  // 3. Searching "EduKabuhayan" returns the core program page
  const progRes = await runGlobalSearch({ query: "EduKabuhayan" });
  assert.ok(
    progRes.items.some(
      (i) => i.type === "page" && i.title.includes("EduKabuhayan")
    )
  );

  // 4. Short query (< 2 chars) returns empty safely
  const shortRes = await runGlobalSearch({ query: "a" });
  assert.equal(shortRes.total, 0);
  assert.equal(shortRes.items.length, 0);

  // 5. Unpublished provisional org charts do not appear in public search
  const presRes = await runGlobalSearch({ query: "Federation President", type: "org_chart" });
  assert.equal(presRes.total, 0);
});
