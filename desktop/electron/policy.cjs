const live = "https://learn.skilltimate.com";
const local = "examapp://local/index.html";
const paused = "examapp://local/paused.html";
const files = {
  "index.html": "text/html; charset=utf-8",
  "paused.html": "text/html; charset=utf-8",
  "style.css": "text/css",
  "shell.js": "text/javascript",
  "logo.png": "image/png",
  "tempo.webp": "image/webp",
  "DM.ttf": "font/ttf",
  "Jakarta.woff2": "font/woff2",
};
// The installed app only ever talks to the production LMS. A loopback test server is
// accepted from the environment by unpackaged QA runs and nowhere else.
function pick(packaged, override) {
  return !packaged && /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(override || "")
    ? override
    : live;
}
function entry(origin, ticket) {
  if (typeof ticket !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(ticket))
    throw Error("Invalid launch ticket");
  return `${origin}/assessment?launch=${ticket}`;
}
function inside(origin, url) {
  try {
    const u = new URL(url);
    return u.origin === origin && !u.username && !u.password;
  } catch {
    return false;
  }
}
// Local pages are exact URLs; their files are served only from the fixed list.
function file(url) {
  if (typeof url !== "string" || !url.startsWith("examapp://local/")) return null;
  const name = url.slice("examapp://local/".length);
  return Object.hasOwn(files, name) ? name : null;
}
function allowed(origin, url) {
  return inside(origin, url) || file(url) !== null || /^(data|blob):/.test(url);
}
module.exports = { live, local, paused, files, pick, entry, inside, file, allowed };
