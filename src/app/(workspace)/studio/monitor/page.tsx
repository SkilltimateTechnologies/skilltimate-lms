import { requireRole } from "@/lib/session";
import { monitor } from "@/services/monitor";
import LiveMonitor from "./LiveMonitor";
import "./monitor.css";
export const metadata = { title: "Live monitor · Studio" };
export default async function MonitorPage() {
  const { user } = await requireRole("admin");
  return <LiveMonitor initial={await monitor(user)} />;
}
