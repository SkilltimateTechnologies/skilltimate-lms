"use client";
import { submissionOpensAt } from "@/lib/exam-time";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CircleCheck,
  Eraser,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CloudCheck,
  Flag,
  ListChecks,
  X,
} from "lucide-react";

type Answer = {
  choice?: string;
  value?: boolean;
  choices?: string[];
  order?: string[];
  pairs?: Record<string, string>;
  text?: string;
};
type Item = { id: string; text: string };
type Question = {
  questionId: string;
  stemHtml: string;
  stemMd: string;
  type: string;
  response: Answer | null;
  isFlagged: boolean;
  options: {
    choices?: Item[];
    left?: Item[];
    right?: Item[];
    items?: Item[];
    select?: number;
    placeholder?: string;
  };
};
type Props = {
  attempt: {
    id: string;
    startedAt: number;
    deadlineAt: number;
    serverNow: number;
  };
  exam: { title: string; mode: string };
  questions: Question[];
};
type Job = {
  route: "flag" | "answer";
  body: { questionId: string; response?: Answer | null; flagged?: boolean };
};

function complete(q: Question) {
  const r = q.response;
  if (!r) return false;
  switch (q.type) {
    case "single_choice":
      return !!r.choice;
    case "true_false":
      return typeof r.value === "boolean";
    case "fill_blank":
      return !!r.text?.trim();
    case "multi_choice":
      return q.options.select
        ? r.choices?.length === q.options.select
        : !!r.choices?.length;
    case "drag_order":
      return !!r.order?.length;
    case "drag_match":
      return !!q.options.left?.every((l) => r.pairs?.[l.id]);
    default:
      return false;
  }
}

function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Inputs({
  q,
  answer,
}: {
  q: Question;
  answer: (value: Answer | null) => void;
}) {
  const { type, options, response: r } = q;
  if (type === "fill_blank")
    return (
      <label className="paper-blank">
        Your answer
        <input
          className="input"
          autoComplete="off"
          maxLength={2000}
          placeholder={options.placeholder}
          value={r?.text ?? ""}
          onChange={(e) => answer({ text: e.target.value })}
        />
      </label>
    );
  if (type === "drag_order") {
    const items = options.items ?? [];
    const order = r?.order ?? items.map((o) => o.id);
    function move(i: number, delta: number) {
      const next = [...order];
      [next[i], next[i + delta]] = [next[i + delta], next[i]];
      answer({ order: next });
    }
    return (
      <>
        <p className="mut">Put the steps in order, starting at the top.</p>
        {order.map((id, i) => {
          const text = items.find((o) => o.id === id)?.text;
          return (
            <div key={id} className="paper-order">
              <b>{i + 1}.</b>
              <span>{text}</span>
              <button
                className="btn ghost"
                aria-label={`Move ${text} up`}
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </button>
              <button
                className="btn ghost"
                aria-label={`Move ${text} down`}
                disabled={i === order.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </button>
            </div>
          );
        })}
        {!r?.order && (
          <button className="btn ghost" onClick={() => answer({ order })}>
            Keep this order
          </button>
        )}
      </>
    );
  }
  if (type === "drag_match")
    return (
      <>
        <p className="mut">Choose a match for each item.</p>
        {options.left?.map((l) => (
          <label className="paper-match" key={l.id}>
            {l.text}
            <select
              className="input"
              value={r?.pairs?.[l.id] ?? ""}
              onChange={(e) => {
                const pairs = { ...r?.pairs };
                if (e.target.value) pairs[l.id] = e.target.value;
                else delete pairs[l.id];
                answer(Object.keys(pairs).length ? { pairs } : null);
              }}
            >
              <option value="">Choose a match</option>
              {options.right?.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.text}
                </option>
              ))}
            </select>
          </label>
        ))}
      </>
    );
  const multi = type === "multi_choice",
    binary = type === "true_false";
  const choices = binary
    ? [
        { id: "true", text: "True" },
        { id: "false", text: "False" },
      ]
    : options.choices;
  const selected = r?.choices ?? [];
  return (
    <>
      <p className="mut">
        {!multi
          ? "Choose one answer."
          : options.select
            ? `Choose ${options.select} answers. ${selected.length} selected.`
            : "Choose all that apply."}
      </p>
      {choices?.map(({ id, text }) => {
        const checked = binary
          ? String(r?.value) === id
          : multi
            ? selected.includes(id)
            : r?.choice === id;
        return (
          <label className="paper-option" key={id} data-selected={checked}>
            <span aria-hidden="true" className="choice-key" />
            <span className="choice-text">{text}</span>
            <input
              type={multi ? "checkbox" : "radio"}
              name={q.questionId}
              checked={checked}
              onChange={() => {
                if (multi) {
                  const next = checked
                    ? selected.filter((v) => v !== id)
                    : [...selected, id];
                  answer(next.length ? { choices: next } : null);
                } else
                  answer(binary ? { value: id === "true" } : { choice: id });
              }}
            />
          </label>
        );
      })}
    </>
  );
}

export default function ExamRunner({ attempt, exam, questions }: Props) {
  const [paper, setPaper] = useState(questions);
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      questions.findIndex((q) => !complete(q)),
    ),
  );
  const [remaining, setRemaining] = useState(
    attempt.deadlineAt - attempt.serverNow,
  );
  const [checks, setChecks] = useState<Record<string, boolean | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"check" | "submit" | null>(null);
  const pending = useRef(new Map<string, Job>());
  const running = useRef<Promise<boolean> | null>(null);
  const review = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const q = paper[index],
    id = q.questionId,
    practice = exam.mode === "practice";
  const answered = paper.filter(complete).length,
    left = paper.length - answered;
  const flagged = paper.filter((item) => item.isFlagged).length;
  const result = `/learn/results/${attempt.id}#completed`;
  const locked = !!busy || remaining <= 0;
  const unlockAt = submissionOpensAt(attempt.startedAt);
  const untilSubmit = remaining - (attempt.deadlineAt - unlockAt);
  const waitMessage =
    unlockAt >= attempt.deadlineAt
      ? `Auto-submits in ${clock(remaining)}`
      : `Submit in ${clock(untilSubmit)}`;

  const post = useCallback(
    async (route: string, body: object) => {
      const res = await fetch(`/api/attempts/${attempt.id}/${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 409) {
        pending.current.clear();
        window.location.replace(result);
        throw new Error("Attempt closed. Opening your report…");
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed. Try again.");
      return data;
    },
    [attempt.id, result],
  );

  // Serialize writes. Replacing an in-flight entry leaves its newest value queued.
  const flush = useCallback((): Promise<boolean> => {
    if (running.current) return running.current;
    if (!pending.current.size) return Promise.resolve(true);
    setSaving(true);
    setError("");
    running.current = (async () => {
      try {
        for (const [key, job] of pending.current) {
          await post(job.route, job.body);
          if (pending.current.get(key) === job) pending.current.delete(key);
        }
        return true;
      } catch (e) {
        setError(
          e instanceof TypeError
            ? "Not saved. Reconnect and try again."
            : `Not saved. ${(e as Error).message}`,
        );
        return false;
      } finally {
        running.current = null;
        setSaving(false);
      }
    })();
    return running.current;
  }, [post]);

  function queue(job: Job) {
    const key = `${job.route}:${job.body.questionId}`;
    pending.current.delete(key);
    pending.current.set(key, job);
    void flush();
  }
  function edit(update: Partial<Question>) {
    setPaper((items) =>
      items.map((item) =>
        item.questionId === id ? { ...item, ...update } : item,
      ),
    );
    if ("response" in update) {
      setChecks((prev) => ({ ...prev, [id]: undefined }));
      queue({
        route: "answer",
        body: { questionId: id, response: update.response },
      });
    } else
      queue({
        route: "flag",
        body: { questionId: id, flagged: update.isFlagged },
      });
  }
  async function finish(action: "submit" | "check") {
    if (busy || (action === "submit" && (locked || untilSubmit > 0))) return;
    setBusy(action);
    setError("");
    try {
      if (!(await flush())) return;
      if (action === "check") {
        const data = await post("check", { questionId: id });
        setChecks((prev) => ({ ...prev, [id]: data.correct }));
      } else {
        await post("submit", {});
        window.location.replace(result);
      }
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Check your connection and try again."
          : (e as Error).message,
      );
    } finally {
      setBusy(null);
    }
  }
  useEffect(() => {
    const end = Date.now() + attempt.deadlineAt - attempt.serverNow;
    const tick = () => {
      const ms = end - Date.now();
      setRemaining(ms);
      if (ms <= 0) {
        clearInterval(timer);
        pending.current.clear();
        window.location.replace(result);
      }
    };
    const timer = setInterval(tick, 1000);
    function warn(e: BeforeUnloadEvent) {
      if (pending.current.size) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    function reconnect() {
      void flush();
    }
    window.addEventListener("online", reconnect);
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [attempt.deadlineAt, attempt.serverNow, result, flush]);
  function jump(i: number) {
    review.current?.close();
    setIndex(i);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  const message = error && (
    <div className="paper-error-text" role="alert">
      {error}{" "}
      {pending.current.size > 0 && (
        <button
          className="btn ghost small"
          disabled={locked}
          onClick={() => void flush()}
        >
          Retry save
        </button>
      )}
    </div>
  );
  const summary = `${answered} answered, ${left} remaining, ${flagged} flagged`;
  return (
    <div className="paper-shell">
      <header>
        <div className="paper-wrap paper-line">
          <strong className="paper-title">{exam.title}</strong>
          <span className="paper-save" role="status">
            {saving ? (
              "Saving…"
            ) : error ? (
              ""
            ) : (
              <>
                <CloudCheck />
                Saved
              </>
            )}
          </span>
          {practice && remaining > 3600000 ? (
            <b className="paper-mode">Practice</b>
          ) : (
            <b
              className="paper-clock"
              role="timer"
              aria-label={`${clock(remaining)} left`}
              data-low={remaining <= 300000}
            >
              <Clock3 />
              {clock(remaining)}
            </b>
          )}
        </div>
        <progress value={answered} max={paper.length} aria-label={summary} />
        {message}
      </header>
      <main className="paper-wrap paper-stage">
        <div className="paper-line">
          <h1 tabIndex={-1} ref={heading}>
            Question {index + 1} of {paper.length}
          </h1>
          <button
            className="btn ghost small"
            disabled={locked}
            aria-pressed={q.isFlagged}
            onClick={() => edit({ isFlagged: !q.isFlagged })}
          >
            <Flag fill={q.isFlagged ? "currentColor" : "none"} />
            {q.isFlagged ? "Flagged" : "Flag"}
          </button>
        </div>
        <div className="paper-prompt">
          <div
            id="paper-stem"
            className="paper-stem"
            dangerouslySetInnerHTML={{ __html: q.stemHtml }}
          />
          <img
            alt=""
            src={practice ? "/friends/pixel.webp" : "/friends/tempo.webp"}
          />
        </div>
        <fieldset key={id} aria-labelledby="paper-stem" disabled={locked}>
          <Inputs q={q} answer={(response) => edit({ response })} />
        </fieldset>
        <div className="paper-actions">
          {practice && (
            <button
              className="btn ghost"
              disabled={!complete(q) || locked || checks[id] !== undefined}
              onClick={() => finish("check")}
            >
              <CircleCheck aria-hidden="true" />
              {busy === "check" ? "Checking…" : "Check answer"}
            </button>
          )}
          {q.response && (
            <button
              className="btn ghost small"
              disabled={locked}
              onClick={() => edit({ response: null })}
            >
              <Eraser aria-hidden="true" />
              Clear answer
            </button>
          )}
          {untilSubmit > 0 && (
            <div className="submit-wait">
              <Clock3 aria-hidden="true" />
              {waitMessage}
            </div>
          )}
        </div>
        <div role="status">
          {checks[id] !== undefined && (
            <p className="paper-check" data-ok={checks[id]}>
              {checks[id]
                ? "Correct. You can move on."
                : "Not quite. Try again or flag this question for later."}
            </p>
          )}
        </div>
        <p className="mut paper-hint">
          {practice
            ? "Check your work as you go. See explanations after you submit."
            : "Saved answers are submitted automatically when time runs out."}
        </p>
      </main>
      <footer>
        <div className="paper-wrap paper-line">
          <button
            className="btn ghost"
            disabled={!index || locked}
            onClick={() => jump(index - 1)}
          >
            <ChevronLeft />
            Back
          </button>
          <button
            className="btn ghost"
            disabled={locked}
            onClick={() => review.current?.showModal()}
          >
            <ListChecks />
            Review
          </button>
          <span className="mut paper-count">
            {answered} of {paper.length} answered
          </span>
          {index + 1 < paper.length ? (
            <button
              className="btn"
              disabled={locked}
              onClick={() => jump(index + 1)}
            >
              Next
              <ChevronRight />
            </button>
          ) : (
            <button
              className="btn"
              disabled={locked}
              onClick={() => review.current?.showModal()}
            >
              Finish
            </button>
          )}
        </div>
      </footer>
      <dialog
        ref={review}
        className="paper-dialog"
        aria-labelledby="paper-review"
      >
        <div className="paper-line">
          <h2 id="paper-review">Review and submit</h2>
          <button
            className="btn ghost"
            disabled={locked}
            aria-label="Close review"
            onClick={() => review.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          {summary}
          {!practice && ` · ${clock(remaining)} left`}
        </p>
        <div className="paper-list">
          {paper.map((item, i) => (
            <button
              key={item.questionId}
              data-answered={complete(item)}
              aria-current={index === i ? "step" : undefined}
              disabled={locked}
              onClick={() => jump(i)}
            >
              <b>{i + 1}.</b>
              <span>{item.stemMd.replace(/[*`#]/g, "")}</span>
              {item.isFlagged && <Flag aria-label="Flagged" />}
              {complete(item) ? (
                <Check aria-label="Answered" />
              ) : (
                <small>{item.response ? "Incomplete" : "Skipped"}</small>
              )}
            </button>
          ))}
        </div>
        <p className="mut">
          {left > 0 && "Missing and incomplete answers count as incorrect. "}You
          can’t change answers after you submit.
        </p>
        {message}
        {untilSubmit > 0 && (
          <div className="submit-wait" id="submit-rule">
            <Clock3 aria-hidden="true" />
            {waitMessage}
          </div>
        )}
        <div className="paper-line">
          <button
            className="btn ghost"
            disabled={locked}
            onClick={() => review.current?.close()}
          >
            Keep working
          </button>
          <button
            className="btn"
            aria-describedby={untilSubmit > 0 ? "submit-rule" : undefined}
            disabled={locked || untilSubmit > 0}
            onClick={() => finish("submit")}
          >
            {busy === "submit" ? "Submitting…" : "Submit exam"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
