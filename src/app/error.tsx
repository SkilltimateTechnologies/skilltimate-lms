"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="panel" role="alert">
      <h2>This page couldn’t load</h2>
      <p>Check your connection and try again.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
