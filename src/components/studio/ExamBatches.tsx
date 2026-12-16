import { useState } from "react";
import { Search } from "lucide-react";

type Batch = { id: string; name: string; orgName: string | null };
export default function ExamBatches({
  batches,
  selected,
  onChange,
}: {
  batches: Batch[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, search] = useState("");
  const [only, showSelected] = useState(false);
  const chosen = new Set(selected);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = batches.filter((b) => {
    const text = `${b.name} ${b.orgName ?? ""}`.toLowerCase();
    return (!only || chosen.has(b.id)) && terms.every((t) => text.includes(t));
  });
  function toggle(id: string) {
    if (chosen.has(id)) chosen.delete(id);
    else chosen.add(id);
    onChange([...chosen]);
  }
  return (
    <div className="exam-batches">
      <div className="eb-tools">
        <button
          type="button"
          aria-pressed={!only}
          onClick={() => showSelected(false)}
        >
          All batches ({batches.length})
        </button>
        <button
          type="button"
          aria-pressed={only}
          onClick={() => {
            search("");
            showSelected(true);
          }}
        >
          Selected ({chosen.size})
        </button>
      </div>
      <div className="eb-search">
        <Search size={18} aria-hidden="true" />
        <input
          className="input"
          type="search"
          aria-label="Search batches"
          placeholder="Search by batch or college"
          value={query}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      <div className="eb-actions">
        <span aria-live="polite">
          {matches.length} shown · {chosen.size} selected
        </span>
        {!only && (
          <button
            type="button"
            disabled={!matches.some((b) => !chosen.has(b.id))}
            onClick={() =>
              onChange([...new Set([...selected, ...matches.map((b) => b.id)])])
            }
          >
            {query.trim() ? "Select matches" : "Select all batches"}
          </button>
        )}
        <button
          type="button"
          disabled={!chosen.size}
          onClick={() => {
            onChange([]);
            showSelected(false);
            search("");
          }}
        >
          Clear
        </button>
      </div>
      <div className="eb-list" role="group" aria-label="Available batches">
        {matches.map((b) => (
          <label key={b.id}>
            <input
              type="checkbox"
              name="batchIds"
              value={b.id}
              checked={chosen.has(b.id)}
              onChange={() => toggle(b.id)}
            />
            <span>
              {b.name}
              {b.orgName && <small>{b.orgName}</small>}
            </span>
          </label>
        ))}
        {!matches.length && (
          <p>
            {only && !chosen.size
              ? "No batches selected."
              : "No matching batches."}
          </p>
        )}
      </div>
    </div>
  );
}
