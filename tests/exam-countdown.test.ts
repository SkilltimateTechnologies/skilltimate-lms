import { test } from "node:test";
import assert from "node:assert/strict";
import { examCountdown } from "@/lib/exam-time";

test("Studio countdown follows the fixed window and never rounds down to zero", () => {
  const minute = 60_000,
    start = Date.UTC(2026, 11, 16, 9),
    end = start + 60 * minute;
  const at = (now: number) => examCountdown(start, end, now);
  assert.equal(at(start - 140 * minute), "Starts in 2 hours 20 minutes");
  assert.equal(at(start - 61 * minute), "Starts in 1 hour 1 minute");
  assert.equal(at(start - 60 * minute), "Starts in 1 hour");
  assert.equal(at(start - 2 * minute + 1), "Starts in 2 minutes");
  assert.equal(at(start - minute), "Starts in 1 minute");
  assert.equal(at(start - 1), "Starts in 1 second");
  assert.equal(at(start), "Live now · Ends in 1 hour");
  assert.equal(at(end - 5000), "Live now · Ends in 5 seconds");
  assert.equal(at(end), "Ended");
  assert.equal(at(end + minute), "Ended");
});
