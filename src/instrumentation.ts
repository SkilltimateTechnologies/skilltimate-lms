// Run only on a deployed Node server or an explicitly enabled isolated test.
// Local development shares live data; never sweep from next dev or a build.
export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PHASE === "phase-production-build"
  )
    return;
  const setting = process.env.LMS_EXAM_SWEEP;
  if (
    setting !== "on" &&
    (setting === "off" || !process.env.RAILWAY_DEPLOYMENT_ID)
  )
    return;
  const { sweepOverdue } = await import("@/services/exams");
  async function tick() {
    let delay = 30000;
    try {
      const count = await sweepOverdue(undefined, 50);
      if (count === 50) delay = 1000;
    } catch {
      console.error("Exam deadline check failed; will retry.");
    } finally {
      setTimeout(tick, delay).unref();
    }
  }
  setTimeout(tick, 5000).unref();
}
