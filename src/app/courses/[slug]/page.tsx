import { courseBySlug, hasAccess } from "@/services/courses";
import { getSession } from "@/lib/session";
import PublicNav from "@/components/PublicNav";
import Link from "next/link";
import { notFound } from "next/navigation";
import { md } from "@/lib/md";
export default async function Course({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await courseBySlug(slug);
  if (!data || data.course.status !== "published") notFound();
  const { course, modules } = data;
  const session = await getSession();
  const access =
    session &&
    (session.user.role === "admin" ||
      session.user.role === "instructor" ||
      (await hasAccess(session.user.id, course.id)));
  return (
    <>
      <PublicNav />
      <main className="main reading">
        <Link href="/courses">All courses</Link>
        <h1>{course.title}</h1>
        <p>{course.subtitle}</p>
        <Link
          className="btn"
          href={
            access
              ? `/learn/${slug}`
              : session
                ? "/learn#redeem"
                : "/auth/sign-up"
          }
        >
          {access
            ? "Open course"
            : session
              ? "Enter an access code"
              : "Create an account"}
        </Link>
        <div
          className="prose"
          dangerouslySetInnerHTML={{ __html: md(course.descriptionMd) }}
        />
        <h2>Course outline</h2>
        {modules.map((m) => (
          <details className="panel" key={m.id}>
            <summary>
              {m.title} ({m.lessons.length})
            </summary>
            {m.lessons.map((l) => (
              <p key={l.id}>{l.title}</p>
            ))}
          </details>
        ))}
      </main>
    </>
  );
}
