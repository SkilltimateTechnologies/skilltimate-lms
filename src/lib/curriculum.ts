import { parseVideo } from "./video";
import { readSheet } from "./import-sheet";

export const keyOf = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
export type Resource = { title: string; url: string };
export type VideoContent = { url: string; description?: string; transcript?: string; resources?: Resource[] };

export function secureLink(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048 || !/^https:\/\/[^\s<>"\\]+$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch { return false; }
}
export function duration(value: string) {
  if (!value.trim()) return null;
  const n = value.trim().split(":").reduce((total, part) => total * 60 + Number(part), 0);
  if (!/^\d+(:[0-5]\d){0,2}$/.test(value.trim()) || n <= 0 || n > 86400) {
    throw new Error("Enter duration in seconds, m:ss or h:mm:ss (up to 24 hours).");
  }
  return n;
}
export function clock(seconds: number | null) {
  return seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "";
}
function field(value: unknown, label: string, limit: number, optional = false) {
  if (optional && value == null) return "";
  if (typeof value !== "string" || (!optional && !value.trim())) throw new Error(`Enter ${label}.`);
  if (value.trim().length > limit) throw new Error(`Use at most ${limit} characters for ${label}.`);
  return value.trim();
}
function link(value: unknown) {
  const url = field(value, "a URL", 2048);
  if (!secureLink(url)) throw new Error("Use an HTTPS link without login details.");
  return url;
}
export function videoContent(input: Record<string, unknown>): VideoContent {
  const url = link(input.url);
  if (!parseVideo(url)) throw new Error("Enter a Gumlet, YouTube or Vimeo video URL, not embed code.");
  const resources = input.resources ?? [];
  if (!Array.isArray(resources) || resources.length > 30) throw new Error("Include up to 30 resources.");
  return { url,
    description: field(input.description, "the description", 30000, true),
    transcript: field(input.transcript, "the transcript", 200000, true),
    resources: resources.map(r => ({ title: field(r?.title, "a resource title", 180), url: link(r?.url) })),
  };
}
export function lessonContent(kind: string, input: Record<string, unknown>) {
  if (!input || typeof input !== "object") throw new Error("Add lesson content.");
  if (kind === "video") return videoContent(input);
  if (kind === "article") return { bodyMd: field(input.bodyMd, "the article text", 200000) };
  if (kind === "pdf" || kind === "resource") {
    return { url: link(input.url), description: field(input.description, "the description", 30000, true) };
  }
  throw new Error("Choose video, article, PDF or resource.");
}

type ExistingModule = { title: string; lessons: { title: string; kind: string; content: Record<string, unknown> }[] };
type ImportRow = { line: number; module: string; title: string; content: VideoContent; durationSeconds: number | null };

/** The browser previews the same plan the server rebuilds from fresh data inside the write transaction. */
export function previewSheet(csv: string, modules: ExistingModule[]) {
  const errors: string[] = [], rows: ImportRow[] = [];
  const titles = new Map<string, Set<string>>(), videos = new Set<string>(), added = new Set<string>();
  for (const m of modules) {
    titles.set(keyOf(m.title), new Set(m.lessons.map(l => keyOf(l.title))));
    for (const l of m.lessons) {
      const video = l.kind === "video" && parseVideo(l.content.url);
      if (video) videos.add(video.embedUrl);
    }
  }
  let sheet;
  try { sheet = readSheet(csv); }
  catch (e) { return { rows, errors: [(e as Error).message], newModules: 0 }; }
  for (const { line, values: v } of sheet) {
    try {
      const moduleTitle = field(v.module, "a module name", 180);
      const title = field(v.title, "a lesson title", 180);
      const durationSeconds = duration(v.duration ?? "");
      const content = videoContent({ ...v, resources: v.resourceTitle || v.resourceUrl
        ? [{ title: v.resourceTitle, url: v.resourceUrl }] : [] });
      const key = keyOf(moduleTitle);
      const existing = titles.get(key);
      const video = parseVideo(content.url)!;
      if (videos.has(video.embedUrl)) throw new Error("Duplicate video URL in this file or course.");
      if (existing?.has(keyOf(title))) throw new Error("Duplicate lesson title in this module.");
      if (!existing) { added.add(key); titles.set(key, new Set()); }
      titles.get(key)!.add(keyOf(title));
      videos.add(video.embedUrl);
      rows.push({ line, module: moduleTitle, title, content, durationSeconds });
    } catch (e) { errors.push(`Line ${line}: ${(e as Error).message}`); }
  }
  return { rows, errors, newModules: added.size };
}
