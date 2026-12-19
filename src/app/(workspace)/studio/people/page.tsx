import { openRequests } from "@/services/course-interest";
import { requireRole } from "@/lib/session";
import { listPeople } from "@/services/studio";
import { roster } from "@/services/roster";
import { db, schema } from "@/db";
import PeopleManager from "@/components/studio/PeopleManager";
import { DEFAULT_STUDENT_PASSWORD } from "@/lib/student-starter";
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
      canCreate={user.role === "admin"}
      defaultPassword={
        user.role === "admin" ? DEFAULT_STUDENT_PASSWORD : undefined
      }
      users={users}
      courses={courses}
      batches={batches}
      members={members}
      grants={enrollments}
      requests={requests}
    />
  );
}
