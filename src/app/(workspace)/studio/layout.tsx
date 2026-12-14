import { requireRole } from "@/lib/session";

export default async function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole("admin", "instructor");
  return children;
}
