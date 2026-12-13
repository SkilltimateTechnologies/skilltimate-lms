"use client";
import { useMemo, useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { clock, previewSheet } from "@/lib/curriculum";
import { columns, maxBytes } from "@/lib/import-sheet";
import { parseVideo } from "@/lib/video";
import { Dialog, save, type Actions, type Section } from "./CurriculumForm";

const template = `data:text/csv;charset=utf-8,${encodeURIComponent(columns.join(",") + "\r\n")}`;
export default function ImportLessons({ courseId, modules, close, saved, live }: Actions & {
  courseId: string; modules: Section[]; live: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState("");
  const [name, setName] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const plan = useMemo(() => csv ? previewSheet(csv, modules) : null, [csv, modules]);
  const count = plan?.rows.length ?? 0;
  const ready = count && !plan?.errors.length && !error && !reading;
  return <Dialog title="Import videos" close={close} wide disabled={!ready}
    submit={ready ? `Import ${count} ${count === 1 ? "video" : "videos"}` : "Import videos"}
    onSave={async () => {
      const result = await save("import-lessons", { courseId, csv });
      if (result.imported !== count) throw new Error("Refresh the curriculum to check how many lessons were saved.");
      saved(`Imported ${result.imported} ${count === 1 ? "video" : "videos"}. ${result.createdModules} new ${result.createdModules === 1 ? "module" : "modules"}.`);
    }}>
    <p>Paste spreadsheet cells or upload a CSV with <strong>module, title, url</strong> in that order. Use Gumlet, YouTube or Vimeo links.</p>
    <div className="cr-actions">
      <input hidden type="file" ref={file} accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={async e => {
        const selected = e.target.files?.[0];
        e.target.value = "";
        if (!selected) return;
        setError(""); setReading(true);
        try {
          if (selected.size > maxBytes) throw new Error("Choose a file under 2 MB.");
          const contents = await selected.text();
          if (!contents.trim() || /[\u0000\uFFFD]/.test(contents)) throw new Error("Choose a non-empty UTF-8 CSV file.");
          setCsv(contents); setName(selected.name);
        } catch (e) { setError((e as Error).message); }
        finally { setReading(false); }
      }} />
      <button type="button" className="btn ghost small" disabled={reading} onClick={() => file.current?.click()}><FileUp size={16} />{reading ? "Reading…" : "Choose CSV"}</button>
      <a href={template} className="cr-link" download="video-lessons.csv"><Download size={16} /> Download template</a>
      {name && <small>{name}</small>}
    </div>
    <details><summary>Optional columns and limits</summary>
      <p>After the URL, add duration (seconds or m:ss), description, transcript, resourceTitle and resourceUrl. Include the header row to skip columns or change their order. Quote CSV cells containing commas or new lines.</p>
      <p>Up to 500 videos and 2 MB per import. Existing module names are matched without case. Lessons append in row order.</p>
    </details>
    <label>Lesson rows<textarea className="input cr-csv" spellCheck={false} rows={5} value={csv} disabled={reading}
      placeholder={"module,title,url\nGetting started,Introduction,https://vimeo.com/…"}
      onChange={e => { setError(""); setCsv(e.target.value); setName(""); }} /></label>
    {error && <p role="alert" className="cr-error">{error}</p>}
    {plan && <>
      <div aria-live="polite" className="cr-split"><strong>Preview</strong>
        <small>{count} valid · {plan.newModules} new {plan.newModules === 1 ? "module" : "modules"} · {plan.errors.length} {plan.errors.length === 1 ? "error" : "errors"}</small>
      </div>
      {!!plan.errors.length && <div className="cr-error"><strong>Fix these rows before importing. Nothing has been added.</strong>
        <ul>{plan.errors.map(message => <li key={message}>{message}</li>)}</ul></div>}
      {!!count && <div className="cr-preview" tabIndex={0} role="region" aria-label="Valid video rows">
        {plan.rows.map(row => <div key={row.line}><small>{row.line}</small><span>{row.module}</span>
          <strong>{row.title}</strong><a href={row.content.url} target="_blank" rel="noopener noreferrer" className="cr-link">
            {parseVideo(row.content.url)?.provider} {clock(row.durationSeconds)}</a></div>)}
      </div>}
      {live && <p>Students with access will see these lessons immediately.</p>}
    </>}
  </Dialog>;
}
