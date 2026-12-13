import { requireRole } from "@/lib/session";
import { db, schema } from "@/db";
import { asc } from "drizzle-orm";
import { listBanks } from "@/services/studio";
import { CourseCard } from "@/components/CourseCard";
import { NewBank } from "@/components/studio/BankDetails";
import { LibraryBig } from "lucide-react";
import Link from "next/link";
import "@/components/studio/curriculum.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Question banks · Studio" };

export default async function BankPage() {
  const session = await requireRole("admin", "instructor");
  const [banks, courses] = await Promise.all([
    listBanks(session.user),
    db.query.courses.findMany({
      columns: { id: true, title: true, certCode: true },
      orderBy: [asc(schema.courses.title)],
    }),
  ]);
  return (
    <div className="studio-library">
      <div className="shelf-title home-title">
        <h1>Question banks</h1>
        <NewBank courses={courses} />
      </div>
      {!courses.length ? (
        <p className="panel">
          <Link href="/studio/courses">Create a course</Link> before adding a
          question bank.
        </p>
      ) : (
        !banks.length && (
          <div className="cr-empty">
            <LibraryBig />
            <h2>Create your first question bank</h2>
            <p>
              Group questions by topic, then use them in practice and mock
              exams.
            </p>
          </div>
        )
      )}
      <div className="course-list-grid">
        {banks.map((bank, index) => (
          <CourseCard
            key={bank.id}
            studio
            index={index}
            title={bank.title}
            href={`/studio/bank/${encodeURIComponent(bank.id)}`}
            action="Open bank"
            linkLabel={`Open bank: ${bank.title}`}
            description={`${bank.certCode} · ${bank.domainCode}`}
            detail={`${bank.total} ${bank.total === 1 ? "question" : "questions"} · ${bank.live} live`}
          />
        ))}
      </div>
    </div>
  );
}
