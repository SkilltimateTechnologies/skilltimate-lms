import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import assert from "node:assert/strict";
import { test } from "node:test";
import LessonView from "../src/components/players/LessonView";
import type { Classroom } from "../src/services/learning";
import { parseVideo } from "../src/lib/video";
import { lessonCheer, videoSrc, playbackSeconds, subscription, resourceUrl, matchingModules } from "../src/components/players/lesson";

const yt = parseVideo("https://youtu.be/abcdefghijk")!;
const vimeo = parseVideo("https://vimeo.com/123/abc")!;
const gumlet = parseVideo("https://play.gumlet.io/embed/abcdefghijk")!;

test("resume URLs preserve Vimeo privacy hashes and use only validated embed hosts", () => {
  assert.equal(videoSrc(vimeo, 45), "https://player.vimeo.com/video/123?h=abc#t=45s");
  assert.equal(new URL(videoSrc(gumlet, 19)).searchParams.get("t"), "19");
  const url = new URL(videoSrc(yt, 38, "https://learn.example.test"));
  assert.equal(url.searchParams.get("origin"), "https://learn.example.test");
  assert.equal(url.searchParams.get("start"), "38");
  assert.equal(videoSrc(vimeo, 0), vimeo.embedUrl);
});

test("player subscriptions request time updates rather than loading third-party scripts", () => {
  assert.deepEqual(subscription(yt), { event: "listening", id: 1 });
  assert.deepEqual(subscription(vimeo), { method: "addEventListener", value: "timeupdate" });
  assert.deepEqual(subscription(gumlet), { context: "player.js", version: "3.0", method: "addEventListener", value: "timeupdate", listener: "lesson" });
});

test("bookmarks accept bounded time messages only from the active frame and exact provider origin", () => {
  const frame = {} as Window;
  const message = { source: frame, origin: "https://player.vimeo.com", data: { event: "timeupdate", data: { seconds: 9.8 } } };
  assert.equal(playbackSeconds(vimeo, frame, message), 9);
  assert.equal(playbackSeconds(vimeo, {} as Window, message), null);
  assert.equal(playbackSeconds(vimeo, frame, { ...message, origin: "https://player.vimeo.com.invalid" }), null);
  const youtube = { source: frame, origin: new URL(yt.embedUrl).origin, data: JSON.stringify({ event: "infoDelivery", info: { currentTime: 42 } }) };
  assert.equal(playbackSeconds(yt, frame, youtube), 42);
  const gum = { source: frame, origin: new URL(gumlet.embedUrl).origin, data: { context: "player.js", event: "timeupdate", value: { seconds: 27 } } };
  assert.equal(playbackSeconds(gumlet, frame, gum), 27);
  for (const data of [null, "invalid", { event: "timeupdate", data: { seconds: -1 } }, { event: "timeupdate", data: { seconds: 90000 } }]) {
    assert.equal(playbackSeconds(vimeo, frame, { ...message, data }), null);
  }
});

test("external lesson links reject executable URLs, embedded credentials and insecure HTTP", () => {
  for (const url of ["javascript:alert(1)", "data:text/html,x", "http://insecure.test", "https://user@unsafe.test", null, []]) {
    assert.equal(resourceUrl(url), null);
  }
  assert.equal(resourceUrl("https://example.test/file.pdf"), "https://example.test/file.pdf");
});

const first = { id: "one", title: "Virtual networks", kind: "video", moduleId: "m1", moduleTitle: "Setup", status: "completed", duration: 124, position: 15, seen: 1, finished: null as number | null };
const lessons = [first, { ...first, id: "two", title: "Routing", status: "started" }, { ...first, id: "three", moduleId: "m2", moduleTitle: "Security", title: "Identity", status: null }];

test("search shows matching lessons or the entire matching module without reordering", () => {
  assert.deepEqual(matchingModules(lessons, " routing "), [[lessons[1]]]);
  assert.deepEqual(matchingModules(lessons, "SETUP"), [lessons.slice(0, 2)]);
  assert.deepEqual(matchingModules(lessons, "none"), []);
  assert.equal(matchingModules(lessons, "").length, 2);
});

function render(kind: string, content: Record<string, unknown>, status = "published") {
  const data = {
    course: { id: "c", slug: "networking", title: "Networking", status },
    outline: lessons, lesson: { ...lessons[1], kind, content },
    notes: [{ id: "a", bodyMd: "<script>alert(1)</script>", createdAt: 1 }],
  } as unknown as Classroom;
  return renderToStaticMarkup(<LessonView data={data} origin="https://learn.example.test" />);
}

test("Gumlet stays embedded without a provider link or empty Details tab", () => {
  const url = gumlet.embedUrl;
  const html = render("video", { url });
  assert.ok(html.includes(`src="${url}`));
  assert.ok(!html.includes("Open on Gumlet") && !html.includes(`href="${url}`));
  assert.ok(!html.includes(">Details<") && html.includes("My notes"));
  const materials = render("video", { url, description: "Overview", resources: [{ title: "Handout", url: "https://example.test/book" }] });
  assert.ok(materials.includes(">Details<") && materials.includes("Overview") && materials.includes("Handout"));
  assert.ok(!materials.includes("Open on Gumlet"));
});

test("student classroom puts the selected lesson, safe materials, notes and outline together", () => {
  const html = render("video", { url: "https://youtu.be/abcdefghijk", transcript: "Spoken words", description: "Overview",
    resources: [{ title: "Handout", url: "https://example.test/book" }, { title: "invalid", url: "javascript:alert(1)" }] });
  for (const text of ["Networking", "Search lessons", "Routing", "Previous", "Complete", "Spoken words", "Handout", "My notes", "Save note", "Edit note",
    "youtube-nocookie.com/embed/abcdefghijk", "/learn/exams", "/learn/networking/three", "&lt;script&gt;"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /<script>|javascript:|Draft preview/);
  // Lessons are numbered through the whole course, not restarted in each module.
  for (const text of ["1. Virtual networks", "2. Routing", "3. Identity"]) assert.ok(html.includes(text), text);
  // Each module shows how many lessons it has, and only the module being watched starts open.
  for (const text of ["2 lessons · 1 done", "1 lesson<"]) assert.ok(html.includes(text), text);
  assert.equal(html.match(/<details open=""/g)?.length, 1);
  assert.equal(html.match(/<details/g)?.length, 2);
  assert.ok(html.indexOf('<details open=""') < html.indexOf("Setup") && html.indexOf("Setup") < html.indexOf("<details>"));
});

test("draft previews show a way back to Studio, invalid providers and PDFs never create arbitrary frames", () => {
  const html = render("video", { url: "https://evil.example.test/embed/1" }, "draft");
  assert.match(html, /Draft preview/);
  assert.match(html, /studio\/courses\/c/);
  assert.doesNotMatch(html, /<iframe|>Details<|Complete and continue/);
  const pdf = render("pdf", { url: "https://example.test/lesson.pdf" });
  assert.match(pdf, /Open PDF/);
  assert.doesNotMatch(pdf, /<iframe/);
  const article = render("article", { bodyMd: "**Read this**<script>unsafe()</script>" });
  assert.match(article, /<strong>Read this<\/strong>/);
  assert.doesNotMatch(article, /<script>|unsafe/);
});

test("lesson cheers rotate and mark real milestones, even in short courses", () => {
  const messages = Array.from({length: 12}, (_, i) => lessonCheer(i+1, 30));
  assert.equal(new Set(messages).size, messages.length);
  assert.ok(messages.every((line) => line.length <= 24 && !line.includes("\n")));
  assert.match(lessonCheer(4, 8), /halfway/i);
  assert.match(lessonCheer(1, 2), /one left/i);
  assert.match(lessonCheer(1, 1), /through/i);
});
