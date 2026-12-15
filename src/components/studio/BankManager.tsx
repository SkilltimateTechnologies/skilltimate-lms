"use client";
import { joinReviewNotes, reviewNotes } from "@/lib/review-notes";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { questionLabels as types } from "@/lib/question-labels";
import LiveStatus from "./LiveStatus";
import { BankDetails } from "./BankDetails";
import { ArrowLeft, Pencil, Plus, Upload, X, LibraryBig } from "lucide-react";
import Editor, { post } from "@/app/(workspace)/studio/bank/Editor";
import type { schema } from "@/db";

type Pool = typeof schema.questionPools.$inferSelect;
type Question = typeof schema.questions.$inferSelect;
type Item = { id: string; text: string };
const template = `type,question,options,answer,explanation,example
single_choice,Which is even?,Three;Four;Five,b,Four is divisible by two.,Four socks make two matching pairs.
multi_choice,Select the vowels.,A;B;E,"a,c",A and E are vowels.
true_false,Three is even.,,false,Three is odd.,Pair up three coins and one is left over.
fill_blank,Two plus two is ___.,Type a number,"4,four",Two pairs make four.,Two bikes have four wheels in total.`;

function QuestionEditor({
  q,
  pool,
  close,
  done,
}: {
  q?: Question;
  pool: Pool;
  close: () => void;
  done: (text: string) => void;
}) {
  const notes = reviewNotes(q?.explanationMd);
  const [type, setType] = useState(q?.type ?? "single_choice");
  const [rows, setRows] = useState(() => {
    const options = (q?.options.choices ?? []) as Item[];
    const selected = (q?.answer.choices ?? [q?.answer.choice]) as string[];
    return options.length
      ? options.map((o) => ({ text: o.text, correct: selected.includes(o.id) }))
      : [
          { text: "", correct: false },
          { text: "", correct: false },
        ];
  });
  const order = (q?.answer.order ?? []) as string[];
  const items = (q?.options.items ?? []) as Item[];
  const right = (q?.options.right ?? []) as Item[];
  const pairs = (q?.answer.pairs ?? {}) as Record<string, string>;
  const [matches, setMatches] = useState(() => {
    const left = (q?.options.left ?? []) as Item[];
    return left.length
      ? left.map((o) => ({
          text: o.text,
          match: right.find((r) => r.id === pairs[o.id])?.text ?? "",
        }))
      : [
          { text: "", match: "" },
          { text: "", match: "" },
        ];
  });
  const single = type === "single_choice";
  async function save(form: FormData) {
    const field = (name: string) => String(form.get(name) ?? "").trim();
    let options: Record<string, unknown> = {},
      answer: Record<string, unknown> = {};
    if (single || type === "multi_choice") {
      const choices = rows.map((row, i) => ({
        id: String.fromCharCode(i + 97),
        text: row.text.trim(),
      }));
      const correct = choices
        .filter((_, i) => rows[i].correct)
        .map((row) => row.id);
      if (
        choices.some((c) => !c.text) ||
        new Set(choices.map((c) => c.text)).size !== choices.length
      )
        throw new Error("Give each choice different text.");
      if (single ? correct.length !== 1 : correct.length < 2)
        throw new Error(
          single
            ? "Mark one correct answer."
            : "Mark at least two correct answers.",
        );
      options = single ? { choices } : { choices, select: correct.length };
      answer = single ? { choice: correct[0] } : { choices: correct };
    } else if (type === "true_false")
      answer = { value: field("value") === "true" };
    else if (type === "fill_blank") {
      const accept = field("accept")
        .split("\n")
        .map((v) => v.trim())
        .filter(Boolean);
      if (!accept.length)
        throw new Error("Enter at least one accepted answer.");
      options = { placeholder: field("placeholder") };
      answer = { accept };
    } else if (type === "drag_order") {
      const items = field("order")
        .split("\n")
        .map((v) => v.trim())
        .filter(Boolean)
        .map((text) => ({ id: crypto.randomUUID(), text }));
      if (
        new Set(items.map((i) => i.text)).size !== items.length ||
        items.length < 2
      )
        throw new Error("Enter at least two distinct steps, one per line.");
      options = { items };
      answer = { order: items.map((o) => o.id) };
    } else {
      const left = matches.map((o) => ({
        id: crypto.randomUUID(),
        text: o.text.trim(),
      }));
      const right = matches.map((o) => ({
        id: crypto.randomUUID(),
        text: o.match.trim(),
      }));
      if (
        [left, right].some(
          (list) =>
            list.some((o) => !o.text) ||
            new Set(list.map((o) => o.text)).size !== list.length,
        )
      )
        throw new Error("Each item and match must be unique and not blank.");
      options = { left, right };
      answer = {
        pairs: Object.fromEntries(left.map((l, i) => [l.id, right[i].id])),
      };
    }
    if (!field("question")) throw new Error("Enter a question.");
    const result = await post("questions", {
      id: q?.id,
      type,
      poolId: pool.id,
      stemMd: field("question"),
      options,
      answer,
      explanationMd: joinReviewNotes(field("explanation"),field("example")),
      status: field("status"),
    });
    done(
      result.versioned
        ? "New version saved. The old question is retired."
        : "Question saved.",
    );
  }
  return (
    <Editor
      title={q ? "Edit question" : "New question"}
      action="Save question"
      close={close}
      save={save}
    >
      <p className="mut">
        {pool.certCode} · {pool.title}
      </p>
      <label>
        Question type
        <select
          className="input"
          value={type}
          disabled={!!q}
          onChange={(e) => {
            setType(e.target.value);
            setRows(rows.map((row) => ({ ...row, correct: false })));
          }}
        >
          {Object.entries(types).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Question
        <textarea
          name="question"
          className="input"
          required
          defaultValue={q?.stemMd}
        />
      </label>
      {(single || type === "multi_choice") && (
        <fieldset>
          <legend>
            {single ? "Mark the correct choice" : "Mark all correct choices"}
          </legend>
          {rows.map((row, i) => (
            <div className="author-choice" key={i}>
              <input
                type={single ? "radio" : "checkbox"}
                name="correct"
                checked={row.correct}
                aria-label={`Choice ${i + 1} is correct`}
                onChange={(e) =>
                  setRows(
                    rows.map((r, n) => ({
                      ...r,
                      correct:
                        i === n ? e.target.checked : !single && r.correct,
                    })),
                  )
                }
              />
              <input
                className="input"
                aria-label={`Choice ${i + 1}`}
                placeholder={`Choice ${i + 1}`}
                required
                value={row.text}
                onChange={(e) =>
                  setRows(
                    rows.map((r, n) =>
                      i === n ? { ...r, text: e.target.value } : r,
                    ),
                  )
                }
              />
              <button
                className="btn ghost small"
                type="button"
                aria-label={`Remove choice ${i + 1}`}
                disabled={rows.length <= 2}
                onClick={() => setRows(rows.filter((_, n) => i !== n))}
              >
                <X size={16} />
              </button>
            </div>
          ))}
          <button
            className="btn ghost small"
            type="button"
            disabled={rows.length >= 26}
            onClick={() => setRows([...rows, { text: "", correct: false }])}
          >
            Add choice
          </button>
        </fieldset>
      )}
      {type === "true_false" && (
        <label>
          Correct answer
          <select
            name="value"
            className="input"
            required
            defaultValue={q ? String(q.answer.value) : ""}
          >
            <option value="">Choose an answer</option>
            <option value="true">True</option>
            <option value="false">False</option>
          </select>
        </label>
      )}
      {type === "fill_blank" && (
        <>
          <label>
            Accepted answers, one per line
            <textarea
              className="input"
              name="accept"
              required
              defaultValue={(q?.answer.accept as string[])?.join("\n")}
            />
          </label>
          <label>
            Hint in the answer box (optional)
            <input
              className="input"
              name="placeholder"
              defaultValue={String(q?.options.placeholder ?? "")}
            />
          </label>
        </>
      )}
      {type === "drag_order" && (
        <label>
          Steps in correct order, one per line
          <textarea
            className="input"
            name="order"
            required
            defaultValue={order
              .map((id) => items.find((o) => o.id === id)?.text)
              .join("\n")}
          />
          <small>Students see shuffled steps.</small>
        </label>
      )}
      {type === "drag_match" && (
        <fieldset>
          <legend>Enter each item beside its correct match</legend>
          {matches.map((row, i) => (
            <div className="author-choice" key={i}>
              <input
                className="input"
                required
                aria-label={`Item ${i + 1}`}
                placeholder="Item"
                value={row.text}
                onChange={(e) =>
                  setMatches(
                    matches.map((r, n) =>
                      i === n ? { ...r, text: e.target.value } : r,
                    ),
                  )
                }
              />
              <input
                className="input"
                required
                aria-label={`Match ${i + 1}`}
                placeholder="Match"
                value={row.match}
                onChange={(e) =>
                  setMatches(
                    matches.map((r, n) =>
                      i === n ? { ...r, match: e.target.value } : r,
                    ),
                  )
                }
              />
              <button
                className="btn ghost small"
                type="button"
                aria-label={`Remove pair ${i + 1}`}
                disabled={matches.length <= 2}
                onClick={() => setMatches(matches.filter((_, n) => i !== n))}
              >
                <X size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn ghost small"
            disabled={matches.length >= 100}
            onClick={() => setMatches([...matches, { text: "", match: "" }])}
          >
            Add pair
          </button>
        </fieldset>
      )}
      <label>
        Explanation for the score report (optional)
        <textarea
          name="explanation"
          className="input"
          placeholder="Explain why the answer is right in one or two sentences."
          defaultValue={notes.explanation}
        />
      </label>
      <label>
        Simple example (optional)
        <textarea
          name="example"
          className="input"
          placeholder="Use a familiar situation to show how the idea works."
          defaultValue={notes.example}
        />
      </label>
      <label>
        Status
        <select
          className="input"
          name="status"
          defaultValue={q?.status ?? "live"}
        >
          {q?.status !== "live" && (
            <>
              <option value="draft">Draft</option>
              <option value="review">In review</option>
            </>
          )}
          <option value="live">Live</option>
          {q && <option value="retired">Retired</option>}
        </select>
        <small>
          {q?.status === "live"
            ? "Saving creates a new version. Retiring keeps the original for reports and discards edits. Update any exams that use this exact question."
            : "Only live questions appear in new exams."}
        </small>
      </label>
    </Editor>
  );
}

export default function BankManager({
  pool,
  questions,
}: {
  pool: Pool;
  questions: Question[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [panel, setPanel] = useState<
    "details" | "question" | "csv" | Question | null
  >(null);
  const [message, setMessage] = useState("");
  const [csv, setCsv] = useState("");
  const [fileError, setFileError] = useState("");
  const live = questions.filter((q) => q.status === "live").length;
  const visible = questions.filter(
    (q) =>
      (!status || q.status === status) &&
      q.stemMd.toLowerCase().includes(search.toLowerCase().trim()),
  );
  function close() {
    setPanel(null);
    setFileError("");
  }
  function done(text: string) {
    close();
    setMessage(text);
    setSearch("");
    setStatus("");
    router.refresh();
  }
  async function upload() {
    if (!csv.trim()) throw new Error("Choose a CSV file or paste rows.");
    const result = await post("questions/import", { poolId: pool.id, csv });
    if (result.errors?.length) {
      router.refresh();
      if (result.imported) setCsv("");
      throw new Error(
        `${result.imported} saved as drafts. ${result.errors.join(" ")}`,
      );
    }
    setCsv("");
    done(
      `Imported ${result.imported} as drafts. Review each question and set its status to Live.`,
    );
    setStatus("draft");
  }
  return (
    <div className="cr-root author-page bank-page">
      <Link className="cr-link" href="/studio/bank" prefetch={false}>
        <ArrowLeft size={16} />
        All question banks
      </Link>
      <div className="cr-split cr-heading">
        <div>
          <h1>{pool.title}</h1>
          <div className="cr-actions">
            <span className="cr-status cr-live">{live} live</span>
            <small>
              {pool.certCode} · {pool.domainCode}
            </small>
          </div>
        </div>
        <div className="cr-actions">
          <button
            className="edit-symbol"
            title="Edit bank details"
            aria-label="Edit bank details"
            onClick={() => setPanel("details")}
          >
            <Pencil size={18} />
          </button>
          <button className="btn ghost" onClick={() => setPanel("csv")}>
            <Upload size={16} />
            Import CSV
          </button>
          <button className="btn" onClick={() => setPanel("question")}>
            <Plus size={18} />
            New question
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      {panel === "details" && <BankDetails bank={pool} close={close} />}
      <div className="cr-split cr-bar">
        <h2>Questions ({questions.length})</h2>
        {!!live && (
          <Link
            className="cr-link"
            href={`/studio/exams/new?bank=${encodeURIComponent(pool.id)}`}
            prefetch={false}
          >
            Build an exam
          </Link>
        )}
      </div>
      {questions.length > 0 && (
        <div className="author-tools">
          <label>
            Find a question
            <input
              type="search"
              className="input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search question text"
            />
          </label>
          <label>
            Status
            <select
              className="input"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="live">Live</option>
              <option value="draft">Draft</option>
              <option value="review">In review</option>
              <option value="retired">Retired</option>
            </select>
          </label>
        </div>
      )}
      {visible.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Question</th>
                <th>Type</th>
                <th>Status</th>
                <th>Question Accuracy</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((q) => (
                <tr key={q.id}>
                  <td>
                    <b>
                      {q.stemMd.slice(0, 140)}
                      {q.stemMd.length > 140 && "…"}
                    </b>
                  </td>
                  <td>{types[q.type]}</td>
                  <td>
                    {q.status === "live" ? (
                      <LiveStatus />
                    ) : (
                      <span className="tag warn">{q.status}</span>
                    )}
                  </td>
                  <td>
                    {q.stats?.attempts
                      ? `${q.stats.correct}/${q.stats.attempts} correct`
                      : "Not attempted"}
                  </td>
                  <td>
                    {q.status !== "retired" && (
                      <button
                        className="edit-symbol"
                        title="Edit"
                        aria-label={`Edit ${q.stemMd.slice(0, 60)}`}
                        onClick={() => setPanel(q)}
                      >
                        <Pencil aria-hidden="true" size={18} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="cr-empty">
          {questions.length ? (
            <p>No matches. Try a different search or status.</p>
          ) : (
            <>
              <LibraryBig />
              <h3>Add your first question</h3>
              <p>
                Choose New question or import a CSV to add questions to this
                bank.
              </p>
            </>
          )}
        </div>
      )}
      {panel === "csv" && (
        <Editor
          title="Import questions"
          action="Import as drafts"
          close={close}
          save={upload}
        >
          <p>
            Import into <b>{pool.title}</b>.{" "}
            <a
              download="question-template.csv"
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`}
            >
              Download CSV template
            </a>
          </p>
          <p className="mut">
            Use the template for single choice, multiple choice, true or false
            and fill in the blank. Separate options with semicolons. Use letters
            for correct choices, such as b or “a,c”. Add a short explanation and a simple example in the last two columns.
          </p>
          <label>
            Choose CSV file
            <input
              className="input"
              type="file"
              accept=".csv,.txt,text/csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setFileError("");
                setCsv("");
                if (file.size > 2000000)
                  return setFileError("Choose a file smaller than 2 MB.");
                try {
                  setCsv(await file.text());
                } catch {
                  setFileError(
                    "Could not read this file. Paste the rows instead.",
                  );
                }
              }}
            />
          </label>
          {fileError && <p role="alert">{fileError}</p>}
          <label>
            CSV rows
            <textarea
              className="input"
              rows={8}
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
              placeholder={template}
              required
            />
          </label>
        </Editor>
      )}
      {panel && (panel === "question" || typeof panel === "object") && (
        <QuestionEditor
          pool={pool}
          q={panel === "question" ? undefined : panel}
          close={close}
          done={done}
        />
      )}
    </div>
  );
}