"use client";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ArrowRight } from "lucide-react";

type Props = {
  title: string;
  action: string;
  close: () => void;
  children: ReactNode;
  save: (data: FormData) => Promise<void>;
  disabled?: boolean;
  danger?: boolean;
  hideCancel?: boolean;
  wide?: boolean;
  curriculum?: boolean;
};

// Keep the editor outside the scrolling list and any parent fieldsets.
export default function StudioPanel(props: Props) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<Panel {...props} />, document.body) : null;
}
function Panel({
  title,
  action,
  close,
  save,
  children,
  disabled,
  danger,
  hideCancel,
  wide,
  curriculum,
}: Props) {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const previous = document.activeElement;
    const workspace = document.querySelector<HTMLElement>(".desk");
    if (workspace) workspace.inert = true;
    const panel = ref.current!;
    const first = Array.from(
      panel.querySelectorAll<HTMLElement>(
        "input:not([type=hidden]):not([type=file]), textarea, select",
      ),
    ).find(
      (node) => node.getClientRects().length && !node.matches(":disabled"),
    );
    (first ?? panel).focus({ preventScroll: true });
    return () => {
      if (workspace) workspace.inert = false;
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <aside
      ref={ref}
      role="dialog"
      aria-modal="true"
      className={`side-editor ${curriculum ? "cr-dialog" : "author-dialog"}${wide ? " cr-wide" : ""}`}
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (!busy) close();
        }
      }}
    >
      <form
        onChange={() => setError("")}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || disabled) return;
          const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          setBusy(true);
          setError("");
          try {
            await save(data);
          } catch (err) {
            setError(
              err instanceof TypeError
                ? "Could not save. Check your connection and try again."
                : err instanceof Error
                  ? err.message
                  : "Could not save. Try again.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <header className="panel-top">
          <button
            className="panel-back"
            type="button"
            aria-label="Close"
            title="Close (Esc)"
            disabled={busy}
            onClick={close}
          >
            <ArrowRight size={21} />
          </button>
          <h2 id={titleId}>{title}</h2>
        </header>
        <div className="panel-scroll">
          <fieldset
            disabled={busy}
            className={curriculum ? "cr-stack" : "author-body"}
          >
            {children}
          </fieldset>
        </div>
        <footer>
          {error && (
            <p role="alert" className="cr-error">
              {error}
            </p>
          )}
          <div className="panel-controls">
            {!hideCancel && (
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={close}
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              className={danger ? "btn cr-danger" : "btn"}
              disabled={busy || disabled}
            >
              {busy ? "Saving…" : action}
            </button>
          </div>
        </footer>
      </form>
    </aside>
  );
}
