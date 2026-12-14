"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import DeleteEmpty, { removeEmpty } from "./DeleteEmpty";
import { Plus } from "lucide-react";
import Editor, { post } from "@/app/(workspace)/studio/bank/Editor";
import type { schema } from "@/db";

type Course = Pick<
  typeof schema.courses.$inferSelect,
  "id" | "title" | "certCode"
>;
type Details =
  | { courses: Course[]; bank?: never }
  | { bank: typeof schema.questionPools.$inferSelect; courses?: never };

export function NewBank({ courses }: { courses: Course[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="btn"
        disabled={!courses.length}
        onClick={() => setOpen(true)}
      >
        <Plus size={18} />
        New bank
      </button>
      {open && <BankDetails courses={courses} close={() => setOpen(false)} />}
    </>
  );
}
export function BankDetails({
  courses,
  bank,
  close,
  blocked,
}: Details & { close: () => void; blocked?: string | null }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  async function save(form: FormData) {
    const certCode =
      bank?.certCode ??
      courses?.find((c) => c.id === form.get("course"))?.certCode;
    const title = String(form.get("title") ?? "").trim(),
      domainCode = String(form.get("code") ?? "").trim();
    if (!certCode) throw new Error("Choose a course.");
    if (!title || !domainCode)
      throw new Error("Enter a bank name and topic code.");
    const { id } = await post("pools", {
      id: bank?.id,
      title,
      certCode,
      domainCode,
    });
    close();
    if (bank) router.refresh();
    else router.push(`/studio/bank/${encodeURIComponent(id)}`);
  }
  if (confirm && bank)
    return (
      <Editor
        key="confirm"
        danger
        title="Delete question bank?"
        action="Confirm deletion"
        close={() => setConfirm(false)}
        save={() => removeEmpty("bank", bank.id)}
      >
        <p>
          Permanently delete <strong>{bank.title}</strong>? This cannot be
          undone.
        </p>
      </Editor>
    );
  return (
    <Editor
      title={bank ? "Edit question bank" : "New question bank"}
      action={bank ? "Save changes" : "Create bank"}
      close={close}
      save={save}
    >
      <label>
        Bank name
        <input
          className="input"
          required
          name="title"
          defaultValue={bank?.title}
          placeholder="Cloud concepts"
        />
      </label>
      {bank ? (
        <p className="mut">Course code: {bank.certCode}</p>
      ) : (
        <label>
          Course
          <select name="course" className="input" required>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.certCode})
              </option>
            ))}
          </select>
          <small>Courses with the same code can share questions.</small>
        </label>
      )}
      <label>
        Topic code
        <input
          className="input"
          name="code"
          required
          placeholder="D1"
          defaultValue={bank?.domainCode}
        />
      </label>
      {bank && (
        <DeleteEmpty
          kind="bank"
          id={bank.id}
          blocked={blocked}
          confirm={() => setConfirm(true)}
        />
      )}
    </Editor>
  );
}
