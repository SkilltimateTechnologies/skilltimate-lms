import { AssessmentEntry } from "@/components/AssessmentGuard";
export const metadata = {
  title: "Secure mode",
  referrer: "no-referrer" as const,
};
export default function Assessment() {
  return <AssessmentEntry />;
}
