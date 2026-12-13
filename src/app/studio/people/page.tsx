import { openRequests } from "@/services/course-interest";
import { requireRole } from "@/lib/session";
import { listPeople } from "@/services/studio";
import { roster } from "@/services/roster";
import { db, schema } from "@/db";
import PeopleManager from "@/components/studio/PeopleManager";
export const metadata = { title: "People" };
export default async function PeoplePage() {
  const { user } = await requireRole("admin", "instructor");
  const [{ users, batches, members }, courses, enrollments, invites, requests] =
    await Promise.all([
      listPeople(user),
      db.query.courses.findMany({
        columns: { id: true, title: true, certCode: true },
        orderBy: schema.courses.title,
      }),
      roster(user),
      db.query.inviteCodes.findMany({
        columns: {
          id: true,
          code: true,
          courseIds: true,
          usedCount: true,
          maxUses: true,
          expiresAt: true,
        },
      }),
      openRequests(user),
    ]);
  return (
    <PeopleManager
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
      invites={invites}
      requests={requests}
    />
  );
}
