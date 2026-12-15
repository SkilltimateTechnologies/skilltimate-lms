import type { VideoSource } from "@/lib/video";
import type { Classroom } from "@/services/learning";

export function matchingModules(outline: Classroom["outline"], query: string) {
  const term = query.trim().toLowerCase();
  const groups = new Map<string, typeof outline>();
  for (const lesson of outline) {
    if (term && !lesson.title.toLowerCase().includes(term) && !lesson.moduleTitle.toLowerCase().includes(term)) continue;
    if (!groups.has(lesson.moduleId)) groups.set(lesson.moduleId, []);
    groups.get(lesson.moduleId)!.push(lesson);
  }
  return Array.from(groups.values());
}

export function resourceUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function videoSrc(source: VideoSource, position: number, origin?: string) {
  const url = new URL(source.embedUrl);
  if (source.provider === "YouTube" && origin) {
    url.searchParams.set("enablejsapi", "1");
    url.searchParams.set("origin", origin);
  }
  if (position > 0) {
    if (source.provider === "Vimeo") url.hash = `t=${position}s`;
    else url.searchParams.set(source.provider === "YouTube" ? "start" : "t", String(position));
  }
  return url.href;
}

export function subscription(source: VideoSource) {
  if (source.provider === "YouTube") return { event: "listening", id: 1 };
  if (source.provider === "Vimeo") return { method: "addEventListener", value: "timeupdate" };
  return { context: "player.js", version: "3.0", method: "addEventListener", value: "timeupdate", listener: "lesson" };
}

export function playbackSeconds(source: VideoSource, frame: Window | null, event: Pick<MessageEvent, "source" | "origin" | "data">) {
  if (!frame || event.source !== frame || event.origin !== new URL(source.embedUrl).origin) return null;
  let message = event.data;
  if (typeof message === "string") {
    if (message.length > 65536) return null;
    try { message = JSON.parse(message); } catch { return null; }
  }
  let seconds: unknown;
  if (source.provider === "YouTube" && message?.event === "infoDelivery") seconds = message.info?.currentTime;
  if (source.provider === "Vimeo" && message?.event === "timeupdate") seconds = message.data?.seconds;
  if (source.provider === "Gumlet" && message?.context === "player.js" && message.event === "timeupdate") seconds = message.value?.seconds;
  return typeof seconds === "number" && seconds >= 0 && seconds <= 86400 ? Math.floor(seconds) : null;
}

const cheers = [
  "You’re off and running!",
  "Small wins add up.",
  "You’re on a roll!",
  "Keep that spark alive.",
  "Look at you go!",
  "Practice builds skill.",
  "You’re gaining ground!",
  "Stay curious.",
  "That’s how you grow.",
  "Keep the rhythm going!",
  "Every rep counts.",
  "You’re getting sharper!",
];

export function lessonCheer(completed: number, total: number) {
  if (completed === total) return "You saw it through!";
  if (completed === total - 1) return "One left. Finish strong!";
  if (completed * 2 === total) return "Halfway! Keep going.";
  return cheers[(completed - 1) % cheers.length];
}
