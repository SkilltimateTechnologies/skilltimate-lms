// HTTP rush: N synthetic students behind ONE address (like a campus network) do the whole exam
// against a disposable local LMS: secure entry, sign-in (some set a first password), lobby, start,
// open the paper, answer every question, keep secure mode renewed, submit, open the result.
// Usage: node exam-rush.mjs <origin> <students> <password> <firstPasswordCount> [thinkMs]
const [origin, countArg, password, firstArg, thinkArg] = process.argv.slice(2);
const N = Number(countArg), FIRST = Number(firstArg), THINK = Number(thinkArg ?? 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = new Map(), failures = [];
let reused = 0;
const note = (name, ms, status) => {
  const s = stats.get(name) ?? { ms: [], bad: new Map() };
  s.ms.push(ms);
  if (status >= 400 || status === 0) s.bad.set(status, (s.bad.get(status) ?? 0) + 1);
  stats.set(name, s);
};
class Student {
  constructor(i) { this.i = i; this.email = `s${i}@example.invalid`; this.jar = new Map(); this.password = password; }
  async call(name, path, { method = "GET", body, headers = {}, expect = [200], plain = false } = {}) {
    const started = performance.now();
    let status = 0, text = "";
    // Like a browser, try once more when an idle kept-alive connection turns out to be closed.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(origin + path, {
          method, redirect: "manual",
          headers: {
            ...(method === "GET" || plain ? {} : { Origin: origin, "Content-Type": "application/json" }),
            Cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "),
            ...headers,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(30000),
        });
        status = res.status;
        for (const line of res.headers.getSetCookie()) {
          const [pair] = line.split(";"), at = pair.indexOf("="), key = pair.slice(0, at), value = pair.slice(at + 1);
          if (!value || /max-age=0/i.test(line)) this.jar.delete(key); else this.jar.set(key, value);
        }
        text = await res.text();
        break;
      } catch (error) {
        text = `${error.message} ${error.cause?.code ?? ""}`;
        if (!["ECONNRESET", "UND_ERR_SOCKET", "EPIPE"].includes(error.cause?.code)) break;
        reused++;
      }
    }
    note(name, performance.now() - started, status);
    if (!expect.includes(status)) {
      const problem = `${name} -> ${status} ${text.slice(0, 90).replace(/\s+/g, " ")}`;
      if (failures.length < 15) failures.push(`student ${this.i}: ${problem}`);
      throw Error(problem);
    }
    try { return JSON.parse(text); } catch { return text; }
  }
  async enter() {
    const { ticket } = await this.call("launch", "/api/assessment/launch", { method: "POST", plain: true, headers: { "X-Skilltimate-Launcher": "portable-4" } });
    await this.call("enter", "/api/assessment/session", { method: "POST", body: { action: "enter", ticket, client: "portable-4", secure: true } });
  }
  renew(paper) {
    return this.call("renew", "/api/assessment/session", { method: "POST", body: { action: "refresh", client: "portable-4", secure: true, paper } });
  }
  async run() {
    await sleep(Math.random() * 3000); // everyone arrives within three seconds
    await this.enter();
    await this.call("sign-in page", "/");
    await this.renew();
    await this.call("sign-in", "/api/auth/sign-in/email", { method: "POST", body: { email: this.email, password: this.password } });
    if (this.i < FIRST) {
      const next = this.password + "-mine";
      const { ticket } = await this.call("first password", "/api/account/first-password", { method: "POST", body: { currentPassword: this.password, newPassword: next } });
      await this.call("sign-out", "/api/auth/sign-out", { method: "POST", body: {} });
      await this.call("enter", "/api/assessment/session", { method: "POST", body: { action: "enter", ticket, client: "portable-4", secure: true } });
      this.password = next;
      await this.call("sign-in", "/api/auth/sign-in/email", { method: "POST", body: { email: this.email, password: next } });
    }
    if (this.i % 20 === 0) {
      // Start downloading the installer and give up part-way, as students on slow links do.
      const res = await fetch(origin + "/api/exam-client", { headers: { Cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
      const reader = res.body.getReader();
      let got = 0;
      while (got < 3_000_000) { const { value, done } = await reader.read(); if (done) break; got += value.length; }
      await reader.cancel();
      note("download, cancelled", 0, res.status);
    }
    await this.call("exams page", "/learn/exams");
    const lobby = await this.call("lobby", "/api/attempts/lobby");
    const { attemptId } = await this.call("start", "/api/attempts", { method: "POST", body: { examId: lobby.open[0].id } });
    // A double click and a retry must land on the same paper.
    const again = await this.call("start again", "/api/attempts", { method: "POST", body: { examId: lobby.open[0].id } });
    if (again.attemptId !== attemptId) throw Error("second paper created");
    await this.call("paper page", `/exam/${attemptId}`);
    const state = await this.call("paper data", `/api/attempts/${attemptId}`);
    let renewed = Date.now();
    await this.renew({ id: attemptId, opened: true, offlineMs: 0 });
    for (const q of state.questions) {
      await sleep(THINK * (0.5 + Math.random()));
      const saved = await this.call("save answer", `/api/attempts/${attemptId}/answer`, { method: "POST", body: { questionId: q.questionId, response: { choice: q.options.choices[this.i % q.options.choices.length].id } } });
      if (saved.saved !== true) throw Error("answer not acknowledged");
      if (Math.random() < 0.1) await this.call("flag", `/api/attempts/${attemptId}/flag`, { method: "POST", body: { questionId: q.questionId, flagged: true } });
      if (Date.now() - renewed > 5000) { renewed = Date.now(); await this.renew({ id: attemptId, opened: false, offlineMs: 0 }); }
    }
    const result = await this.call("submit", `/api/attempts/${attemptId}/submit`, { method: "POST", body: {} });
    if (result.scaled != null || result.passed != null) throw Error("score sent before the window ended");
    const page = await this.call("result page", `/learn/results/${attemptId}`);
    if (!/You can check your results at/.test(page) || /\/1000|Below pass mark|Passed/.test(page)) { failures.push(`student ${this.i}: result page shows a score or lacks the notice`); throw Error("result page"); }
    await this.call("results list", "/learn/results");
    await this.call("sign-out", "/api/auth/sign-out", { method: "POST", body: {} });
  }
}
const started = performance.now();
const outcome = await Promise.allSettled(Array.from({ length: N }, (_, i) => new Student(i).run()));
const done = outcome.filter((o) => o.status === "fulfilled").length;
console.log(`students finished ${done}/${N} in ${((performance.now() - started) / 1000).toFixed(1)} s`);
let requests = 0, bad = 0;
for (const [name, s] of stats) {
  const ms = s.ms.sort((a, b) => a - b), at = (p) => Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * p))]);
  requests += ms.length;
  for (const n of s.bad.values()) bad += n;
  console.log(`${name.padEnd(15)} n=${String(ms.length).padStart(5)} median ${String(at(0.5)).padStart(5)} ms  p95 ${String(at(0.95)).padStart(5)}  max ${String(at(1)).padStart(5)}  errors ${s.bad.size ? JSON.stringify([...s.bad]) : "none"}`);
}
console.log(`requests ${requests}, failed ${bad}, resent after a closed idle connection ${reused}`);
for (const line of failures) console.log("FAILURE", line);
process.exit(done === N && bad === 0 ? 0 : 1);
