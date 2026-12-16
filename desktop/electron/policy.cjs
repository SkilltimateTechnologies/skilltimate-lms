const origin = "https://learn.skilltimate.com";
const entry = origin + "/assessment";
function allowSender(url) {
  return url === "examapp://local/index.html";
}
function allowPage(raw) {
  try {
    const u = new URL(raw);
    return (
      u.origin === origin &&
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      /^\/(?:assessment|first-password|learn\/exams|learn\/results(?:\/[\w-]+)?|exam\/[\w-]+)?$/.test(
        u.pathname,
      )
    );
  } catch {
    return false;
  }
}
async function requestTicket(request) {
  const response = await request(origin + "/api/assessment/launch", {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    headers: { "X-Skilltimate-Launcher": "portable-3" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Launch unavailable");
  const { ticket } = await response.json();
  if (
    typeof ticket !== "string" ||
    ticket.length !== 43 ||
    !/^[\w-]+$/.test(ticket)
  )
    throw Error("Invalid ticket");
  return ticket;
}
module.exports = { allowSender, allowPage, requestTicket, entry };
