import { test } from "node:test";
import assert from "node:assert/strict";
import { groupExams } from "../src/lib/exam-groups";
const exams = [
  { id: "new" },
  { id: "active" },
  { id: "finished" },
  { id: "expired" },
];
const history = [
  { examId: "active", status: "in_progress" },
  { examId: "active", status: "submitted" },
  { examId: "finished", status: "submitted" },
  { examId: "finished", status: "submitted" },
  { examId: "expired", status: "auto_submitted" },
];
test("Finished lists one card per exam, even after repeated attempts or automatic submission", () => {
  const g = groupExams(exams, history);
  assert.deepEqual(g.finished, exams.slice(2));
  assert.deepEqual(g.available, [exams[0]]);
  assert.deepEqual(g.active, [exams[1]]);
});
test("An active retake stays resumable and moves back to Finished once submitted", () => {
  const done = history.map((x) => ({ ...x, status: "submitted" }));
  assert.deepEqual(groupExams(exams, done).finished, exams.slice(1));
  assert.deepEqual(groupExams(exams, []).available, exams);
});
