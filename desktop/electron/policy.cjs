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
    headers: { "X-Skilltimate-Launcher": "portable-2" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Launch unavailable");
  const { ticket } = await response.json();
  await open(assessmentUrl(ticket));
}
module.exports = { assessmentUrl, allowSender, launch };
