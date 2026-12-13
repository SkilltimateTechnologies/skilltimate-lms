import { publicCatalog } from "@/services/courses";
import PublicNav from "@/components/PublicNav";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
export const metadata = { title: "Course catalog" };
export default async function Courses() {
  const courses = await publicCatalog();
  return (
    <>
      <PublicNav />
      <main className="main reading">
        <h1>Course catalog</h1>
        <div className="lined">
          {courses.map((c) => (
            <Link key={c.id} className="itemline" href={`/courses/${c.slug}`}>
              <span className="codebox">{c.certCode}</span>
              <span>
                <strong>{c.title}</strong>
                <small>{c.subtitle}</small>
              </span>
              <ChevronRight />
            </Link>
          ))}
          {!courses.length && <p>There are no published courses yet.</p>}
        </div>
      </main>
    </>
  );
}
