import assert from "node:assert/strict";
import test from "node:test";
import { readPosition, savePosition } from "../src/lib/exam-position";

test("refresh restores only this attempt’s position and valid review filter", () => {
  let value = "";
  const storage = {
    getItem: () => value,
    setItem: (_: string, next: string) => { value = next; },
  };
  const paper = { count: 45, flagged: 3, left: 7 };
  for (const filter of [null, "all", "flagged", "unanswered"] as const) {
    savePosition(storage, "current", 37, filter);
    assert.deepEqual(readPosition(storage, "current", paper), { index: 37, filter });
    assert.equal(readPosition(storage, "other", paper), null);
    assert.equal(readPosition(storage, "current", { ...paper, count: 37 }), null);
  }
  assert.deepEqual(readPosition(storage, "current", { ...paper, left: 0 }), {
    index: 37, filter: "all",
  });
  savePosition(storage, "current", 0, "flagged");
  assert.deepEqual(readPosition(storage, "current", { ...paper, flagged: 0 }), {
    index: 0, filter: "all",
  });
  for (const index of [-1, 0.5, 45]) {
    savePosition(storage, "current", index, null);
    assert.equal(readPosition(storage, "current", paper), null);
  }
  value = "broken";
  assert.equal(readPosition(storage, "current", paper), null);
});
