"use client";
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ExamVisible } from "./ExamVisibility";
import { readPosition, savePosition, tabStorage, type ReviewFilter } from "@/lib/exam-position";
import {
  ArrowDown,
  ArrowUp,
  Check,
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
  exam: { title: string; mode?: string };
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
  const minutes = Math.floor(s / 60);
  const prefix =
    minutes >= 60
      ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`
      : minutes;
  return `${prefix}:${String(s % 60).padStart(2, "0")}`;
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
  const visible = useContext(ExamVisible);
  const restored = useRef(false);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(new Map<string, Job>());
  const typing = useRef<number | undefined>(undefined);
  const running = useRef<Promise<boolean> | null>(null);
  const review = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const q = paper[index],
    id = q.questionId;
  const answered = paper.filter(complete).length,
    left = paper.length - answered;
  const flagged = paper.filter((item) => item.isFlagged).length;
  const result = `/learn/results/${attempt.id}#completed`;
  const locked = !!busy || remaining <= 0;

  const post = useCallback(
    async (route: string, body: object) => {
      // These operations set absolute state; submission is idempotent on the server.
      for (let retry = 0; ; retry++) {
        let res: Response | undefined;
        try {
          res = await fetch(`/api/attempts/${attempt.id}/${route}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            keepalive: true,
            signal: AbortSignal.timeout(10000),
          });
        } catch {
          // A timeout can mean the commit succeeded but the acknowledgement was lost.
        }
        if (res?.status === 423) {
          pending.current.clear();
          window.location.replace("/learn/exams");
          throw new Error("Opening your scheduled exam…");
        }
        if (res?.status === 409) {
          pending.current.clear();
          window.location.replace(result);
          throw new Error("Attempt closed. Opening your report…");
        }
        if (res && res.status !== 429 && res.status < 500) {
          const data = await res.json();
          if (!res.ok)
            throw new Error(data.error || "Request failed. Try again.");
          if (route === "submit" && data.attemptId !== attempt.id)
            throw new Error("Submission not confirmed. Retry.");
          return data;
        }
        if (retry >= 3)
          throw new Error(
            "Could not confirm the save. Check your connection and retry.",
          );
        await new Promise((resolve) =>
          setTimeout(resolve, (350 + Math.random() * 250) * 2 ** retry),
        );
      }
    },
    [attempt.id, result],
  );

  // Serialize writes. Replacing an in-flight entry leaves its newest value queued.
  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(typing.current);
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
    if (
      job.body.response?.text !== undefined &&
      remaining > 5000 &&
      !running.current
    ) {
      setSaving(true);
      window.clearTimeout(typing.current);
      typing.current = window.setTimeout(() => void flush(), 300);
    } else void flush();
  }
  function edit(update: Partial<Question>) {
    setPaper((items) =>
      items.map((item) =>
        item.questionId === id ? { ...item, ...update } : item,
      ),
    );
    if ("response" in update) {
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
  async function finish() {
    if (locked) return;
    setBusy(true);
    setError("");
    try {
      if (!(await flush())) return;
      await post("submit", {});
      window.location.replace(result);
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Check your connection and try again."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const end = performance.now() + attempt.deadlineAt - attempt.serverNow;
    const tick = () => {
      const ms = end - performance.now();
      setRemaining(ms);
      if (ms <= 0) {
        clearInterval(timer);
        window.clearTimeout(typing.current);
        // Only the server can finalize at the deadline. Never upload late edits.
        pending.current.clear();
        window.location.replace(result);
      }
    };
    const timer = setInterval(tick, 1000);
    function warn(e: BeforeUnloadEvent) {
      if (pending.current.size) {
        void flush();
        e.preventDefault();
        e.returnValue = true;
      }
    }
    function reconnect() {
      if (performance.now() < end) void flush();
    }
    function onVisibility() {
      tick();
      if (document.hidden) reconnect();
    }
    window.addEventListener("online", reconnect);
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(typing.current);
    };
  }, [attempt.deadlineAt, attempt.serverNow, result, flush]);
  // Restore only after the server has returned this owned, active attempt
  // and the secure host has confirmed it is safe to show the paper.
  useLayoutEffect(() => {
    if (restored.current || !visible || locked) return;
    restored.current = true;
    const storage = tabStorage();
    const saved = readPosition(storage, attempt.id, { count: paper.length, flagged, left });
    if (!saved) {
      savePosition(storage, attempt.id, index, null);
      return;
    }
    setIndex(saved.index);
    if (saved.filter) {
      setReviewFilter(saved.filter);
      review.current?.showModal();
    }
  }, [attempt.id, visible, locked, index, paper.length, flagged, left]);

  function showReview(filter: ReviewFilter) {
    if (locked || !visible) return;
    if (!review.current?.open) {
      void flush();
      review.current?.showModal();
    }
    setReviewFilter(filter);
    savePosition(tabStorage(), attempt.id, index, filter);
  }
  function closeReview() {
    savePosition(tabStorage(), attempt.id, index, null);
    review.current?.close();
  }
  function jump(i: number) {
    savePosition(tabStorage(), attempt.id, i, null);
    void flush();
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
  const summary = `${answered} answered, ${left} remaining, ${flagged} marked for review`;
  return (
    <div className="paper-shell" data-attempt={attempt.id}>
      <header>
        <div className="paper-wrap paper-line">
          <img className="paper-logo" src="/brand/logo.png" width="124" height="29" alt="Skilltimate" />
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
          <b
            className="paper-clock"
            role="timer"
            aria-label={`${clock(remaining)} left`}
            data-low={remaining <= 300000}
          >
            <Clock3 />
            {clock(remaining)}
          </b>
        </div>
        <progress value={answered} max={paper.length} aria-label={summary} />
        {message}
      </header>
      <main className="paper-wrap paper-stage">
        <div className="paper-line">
          <h1 tabIndex={-1} ref={heading}>
            Question {index + 1} of {paper.length}
          </h1>
          <label className="review-later">
            <input
              type="checkbox"
              name="review-later"
              checked={q.isFlagged}
              disabled={locked}
              onChange={(e) => edit({ isFlagged: e.currentTarget.checked })}
            />
            Review later
          </label>
        </div>
        <div className="paper-prompt">
          <div
            id="paper-stem"
            className="paper-stem"
            dangerouslySetInnerHTML={{ __html: q.stemHtml }}
          />
          <img alt="" src="/friends/tempo.webp" />
        </div>
        <fieldset key={id} aria-labelledby="paper-stem" disabled={locked}>
          <Inputs q={q} answer={(response) => edit({ response })} />
        </fieldset>
        <div className="paper-actions">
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
        </div>
        <p className="mut paper-hint">
          Saved answers submit automatically when time runs out.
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
            onClick={() => showReview("all")}
          >
            <ListChecks />
            Review{flagged > 0 ? ` (${flagged})` : ""}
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
              onClick={() => showReview("all")}
            >
              Finish
            </button>
          )}
        </div>
      </footer>
      <dialog
        ref={review}
        onCancel={closeReview}
        className="paper-dialog"
        aria-labelledby="paper-review"
      >
        <div className="paper-line">
          <h2 id="paper-review">Review and submit</h2>
          <button
            className="btn ghost"
            disabled={locked}
            aria-label="Close review"
            onClick={closeReview}
          >
            <X />
          </button>
        </div>
        <p>
          {summary}
          {` · ${clock(remaining)} left`}
        </p>
        <div
          className="review-filter"
          role="group"
          aria-label="Questions to review"
        >
          <button
            type="button"
            aria-pressed={reviewFilter === "all"}
            onClick={() => showReview("all")}
          >
            All ({paper.length})
          </button>
          <button
            type="button"
            aria-pressed={reviewFilter === "flagged"}
            disabled={!flagged}
            onClick={() => showReview("flagged")}
          >
            Review later ({flagged})
          </button>
          <button
            type="button"
            aria-pressed={reviewFilter === "unanswered"}
            disabled={!left}
            onClick={() => showReview("unanswered")}
          >
            Unanswered ({left})
          </button>
        </div>
        <div className="paper-list" key={reviewFilter}>
          {paper.map((item, i) => {
            const done = complete(item);
            if (reviewFilter === "flagged" && !item.isFlagged) return null;
            if (reviewFilter === "unanswered" && done) return null;
            return (
              <button
                key={item.questionId}
                data-answered={done}
                aria-current={index === i ? "step" : undefined}
                disabled={locked}
                onClick={() => jump(i)}
              >
                <b>{i + 1}.</b>
                <span>{item.stemMd.replace(/[*`#]/g, "")}</span>
                {item.isFlagged && <Flag aria-label="Marked for review" />}
                {done ? (
                  <Check aria-label="Answered" />
                ) : (
                  <small>{item.response ? "Incomplete" : "Skipped"}</small>
                )}
              </button>
            );
          })}
        </div>
        <p className="mut">
          {left > 0 && "Missing and incomplete answers count as incorrect. "}You
          can’t change answers after you submit.
        </p>
        {message}
        <div className="paper-line">
          <button
            className="btn ghost"
            disabled={locked}
            onClick={closeReview}
          >
            Keep working
          </button>
          <button className="btn" disabled={locked} onClick={finish}>
            {busy ? "Submitting…" : "Submit exam"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
