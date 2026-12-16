import { AssessmentEntry } from "@/components/AssessmentGuard";
export const metadata = {
  title: "Exam client",
  referrer: "no-referrer" as const,
};
export default function Assessment() {
  return <AssessmentEntry />;
}
