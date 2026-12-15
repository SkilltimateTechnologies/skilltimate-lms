import { examScheduleReady } from "@/services/exam-ready";
import ExamUnavailable from "@/components/ExamUnavailable";
import { requireRole } from "@/lib/session";
import { monitor } from "@/services/monitor";
import LiveMonitor from "./LiveMonitor";
import "./monitor.css";
export const metadata = { title: "Live monitor · Studio" };
export default async function MonitorPage() {
  const { user } = await requireRole("admin");
  if (!(await examScheduleReady()))
    return <ExamUnavailable title="Live monitor" studio />;
  return <LiveMonitor initial={await monitor(user)} />;
}
