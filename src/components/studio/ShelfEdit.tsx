"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, LoaderCircle } from "lucide-react";
import type { libraryDetails } from "@/services/library";
import { CourseDetails } from "./NewCourse";
import { BankDetails } from "./BankDetails";
import { libraryPath } from "./DeleteEmpty";

type Details = Awaited<ReturnType<typeof libraryDetails>>;
export default function ShelfEdit({
  kind,
  id,
  title,
}: {
  kind: "bank" | "course";
  id: string;
  title: string;
}) {
  const [data, setData] = useState<Details | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const label = `Edit ${kind === "bank" ? "question bank" : "course"}: ${title}`;
  function close() {
    setData(null);
  }
  async function edit() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/studio/" + libraryPath(kind, id), {
        cache: "no-store",
      });
      const result = await res.json();
      if (!res.ok || result.kind !== kind)
        throw new Error(result.error || "Could not load details.");
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load details.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-busy={loading}
        className="edit-symbol shelf-edit"
        onClick={edit}
      >
        {loading ? <LoaderCircle size={18} /> : <Pencil size={18} />}
      </button>
      {error && <span role="alert">{error}</span>}
      {data?.kind === "course" && (
        <CourseDetails
          course={data.item}
          blocked={data.blocked}
          close={close}
          saved={() => {
            close();
            router.refresh();
          }}
        />
      )}
      {data?.kind === "bank" && (
        <BankDetails bank={data.item} blocked={data.blocked} close={close} />
      )}
    </>
  );
}
