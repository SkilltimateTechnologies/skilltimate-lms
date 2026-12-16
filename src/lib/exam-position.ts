export type ReviewFilter = "all" | "flagged" | "unanswered";
type Position = { index: number; filter: ReviewFilter | null };
const key = "learn:exam-position";

// A tab-local bookmark, never a copy of the paper, credentials, answers or clock.
export function savePosition(
  storage: Pick<Storage, "setItem"> | undefined,
  attempt: string,
  index: number,
  filter: ReviewFilter | null,
) {
  try {
    storage?.setItem(key, JSON.stringify({ attempt, index, filter }));
  } catch {
    // Storage may be restricted; navigation must still work.
  }
}

export function readPosition(
  storage: Pick<Storage, "getItem"> | undefined,
  attempt: string,
  paper: { count: number; flagged: number; left: number },
): Position | null {
  try {
    const saved = JSON.parse(storage?.getItem(key) || "null");
    if (saved?.attempt !== attempt) return null;
    const { index, filter } = saved;
    if (!Number.isInteger(index) || index < 0 || index >= paper.count) return null;
    if (filter === null) return { index, filter: null };
    if (filter === "flagged" && paper.flagged) return { index, filter };
    if (filter === "unanswered" && paper.left) return { index, filter };
    return { index, filter: "all" };
  } catch {
    return null;
  }
}

export function tabStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}
