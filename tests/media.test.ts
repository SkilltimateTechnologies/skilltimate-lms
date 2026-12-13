import { test } from "node:test";
import assert from "node:assert/strict";
import { md } from "../src/lib/md";
import { parseVideo } from "../src/lib/video";
test("canonical provider embeds keep unlisted hashes and remove tracking", () => {
  const id = "M7lc1UVf-VE";
  for (const url of [
    `https://youtu.be/${id}?si=random`,
    `https://www.youtube.com/watch?v=${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
  ])
    assert.equal(
      parseVideo(url)?.embedUrl,
      `https://www.youtube-nocookie.com/embed/${id}`,
    );
  assert.equal(
    parseVideo("https://vimeo.com/12345678/f10fbac012")?.embedUrl,
    "https://player.vimeo.com/video/12345678?h=f10fbac012",
  );
  assert.equal(
    parseVideo(
      "https://play.gumlet.io/embed/64be6a1705ab8a164db198a5?autoplay=1",
    )?.embedUrl,
    "https://play.gumlet.io/embed/64be6a1705ab8a164db198a5",
  );
});
test("rejects untrusted video URLs", () => {
  for (const value of [
    undefined,
    {},
    "http://vimeo.com/123",
    "https://vimeo.com.invalid/123",
    "https://vimeo.com@other.com/123",
    "<iframe>",
    "javascript:1",
    "https://youtube.com/watch?v=oops",
  ])
    assert.equal(parseVideo(value), null);
});
test("articles allow formatting but never arbitrary scripts or markup", () => {
  const html = md(
    "**Hi** <script>alert(1)</script> [bad](javascript:alert) <img src=x onerror=alert(1)>",
  );
  assert.match(html, /<strong>Hi/);
  assert.doesNotMatch(html, /script|onerror|<img/);
});
