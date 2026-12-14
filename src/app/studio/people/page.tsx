import { mailReady } from "@/services/zavu";
import { openRequests } from "@/services/course-interest";
import { requireRole } from "@/lib/session";
import { listPeople } from "@/services/studio";
import { roster } from "@/services/roster";
import { db, schema } from "@/db";
import PeopleManager from "@/components/studio/PeopleManager";
export const metadata = { title: "People" };
export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { user } = await requireRole("admin", "instructor");
  const [{ users, batches, members }, courses, enrollments, requests] =
    await Promise.all([
      listPeople(user),
      db.query.courses.findMany({
        columns: { id: true, title: true, certCode: true },
        orderBy: schema.courses.title,
      }),
      roster(user),
      openRequests(user),
    ]);
  return (
    <PeopleManager
      startOnBatches={(await searchParams).tab === "batches"}
      emailStarter={mailReady()}
      canCreate={user.role === "admin"}
      users={users.map(({ id, name, email, role }) => ({
        id,
        name,
        email,
        role,
      }))}
      courses={courses}
      batches={batches}
      members={members}
      grants={enrollments}
      requests={requests}
    />
  );
}
