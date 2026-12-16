const origin = "https://learn.skilltimate.com";
function assessmentUrl(ticket) {
  if (
    typeof ticket !== "string" ||
    ticket.length !== 43 ||
    !/^[A-Za-z0-9_-]+$/.test(ticket)
  )
    throw Error("Invalid launch ticket");
  return `ms-edu-secureassessment:${origin}/assessment?launch=${ticket}#enforceLockdown`;
}
function allowSender(url) {
  return url === "examapp://local/index.html";
}
async function launch(request, open) {
  const response = await request(origin + "/api/assessment/launch", {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    headers: { "X-Skilltimate-Launcher": "portable-4" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Launch unavailable");
  const { ticket } = await response.json();
  await open(assessmentUrl(ticket));
}
// Windows can activate a packaged URI handler without exposing a display name.
// Only an actual activation failure should show the device-specific message.
async function startWindows(platform, request, open) {
  if (platform !== "win32") return "unsupported";
  let activating = false;
  try {
    await launch(request, async (uri) => {
      activating = true;
      await open(uri);
    });
    return "started";
  } catch {
    return activating ? "unsupported" : "unavailable";
  }
}
module.exports = { assessmentUrl, allowSender, launch, startWindows };