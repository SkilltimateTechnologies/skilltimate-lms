import test from "node:test";
import assert from "node:assert/strict";
import { nextLesson } from "../src/lib/path";
const steps = [
  { id: "a", status: "completed", seen: 60 },
  { id: "b", status: null, seen: 0 },
  { id: "c", status: "started", seen: 40 },
];
test("resume the last unfinished lesson, otherwise select first gap", () => {
  assert.equal(nextLesson(steps)?.id, "c");
  assert.equal(nextLesson(steps.slice(0, 2))?.id, "b");
  assert.equal(nextLesson(steps.slice(0, 1)), undefined);
  assert.equal(nextLesson([]), undefined);
});
