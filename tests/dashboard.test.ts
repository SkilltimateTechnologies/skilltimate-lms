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
test("a finished lesson opened again later is where the student resumes; one just finished is not", () => {
  const done = { id: "a", status: "completed", seen: 60, finished: 60 };
  const open = { id: "c", status: "started", seen: 40, finished: null };
  const rest = { id: "d", status: null, seen: 0, finished: null };
  assert.equal(nextLesson([done, open, rest])?.id, "c"); // just finished a: carry on with c
  assert.equal(nextLesson([{ ...done, seen: 90 }, open, rest])?.id, "a"); // went back to a after finishing it
  assert.equal(nextLesson([{ ...done, seen: 90 }, rest])?.id, "a");
  assert.equal(nextLesson([{ ...done, seen: 30 }, open, rest])?.id, "c"); // c was opened after a
  assert.equal(nextLesson([done, rest])?.id, "d");
  // A finished course has nothing to resume, even while re-watching.
  assert.equal(nextLesson([{ ...done, seen: 90 }]), undefined);
});
