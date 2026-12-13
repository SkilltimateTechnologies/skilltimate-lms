import Link from "next/link";
export default function Missing() {
  return (
    <section className="main">
      <h1>Page not found</h1>
      <p>This link may have changed or the course is not available.</p>
      <Link className="btn" href="/">
        Go home
      </Link>
    </section>
  );
}
