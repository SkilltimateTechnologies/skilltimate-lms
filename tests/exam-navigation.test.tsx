import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import assert from "node:assert/strict";
import ExamRunner from "../src/components/ExamRunner";
for (const mode of ["practice", "exam"]) {
  test(`${mode} offers immediate submission, keeps the exam clock and has no exit action`, () => {
    const html = renderToStaticMarkup(
      <ExamRunner
        attempt={{ id: "one", startedAt: 0, serverNow: 0, deadlineAt: 2700000 }}
        exam={{ title: "Sample", mode }}
        questions={[
          {
            questionId: "q",
            stemHtml: "Question",
            stemMd: "Question",
            type: "true_false",
            response: null,
            isFlagged: false,
            options: {},
          },
        ]}
      />,
    );
    assert.doesNotMatch(html, /\bexit\b|\bquit\b|href="\/learn/i);
    assert.match(html, /type="checkbox"[^>]*name="review-later"/);
    assert.match(html, /Review later/);
    assert.match(html, /<img[^>]+src="\/brand\/logo\.png"[^>]+alt="Skilltimate"/);
    assert.match(html, /Review and submit/);
    assert.match(html, /<button(?![^>]*disabled)[^>]*>Submit exam<\/button>/);
    assert.doesNotMatch(html, /Submit in |submit-wait|submit-rule/);
    assert.match(html, /45:00/);
    assert.doesNotMatch(html, /Check answer|practice|mock/i);
  });
}