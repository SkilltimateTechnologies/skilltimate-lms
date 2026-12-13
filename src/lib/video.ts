export type VideoSource = {
  provider: "YouTube" | "Vimeo" | "Gumlet";
  embedUrl: string;
};
// URLs, not pasted markup. Always construct the iframe origin ourselves.
export function parseVideo(value: unknown): VideoSource | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password)
    return null;
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname.replace(/\/$/, "");
  if (
    [
      "youtube.com",
      "m.youtube.com",
      "youtube-nocookie.com",
      "youtu.be",
    ].includes(host)
  ) {
    const id =
      host === "youtu.be"
        ? path.slice(1)
        : path === "/watch"
          ? url.searchParams.get("v")
          : path.match(/^\/(?:embed|shorts|live)\/(.+)$/)?.[1];
    if (id && /^[a-zA-Z0-9_-]{11}$/.test(id))
      return {
        provider: "YouTube",
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      };
  }
  if (host === "player.vimeo.com" || host === "vimeo.com") {
    const match = path.match(/^\/(?:video\/)?(\d{1,15})(?:\/([a-z0-9]+))?$/i);
    if (!match) return null;
    const hash = match[2] || url.searchParams.get("h");
    if (hash && !/^[a-z0-9]{1,64}$/i.test(hash)) return null;
    return {
      provider: "Vimeo",
      embedUrl: `https://player.vimeo.com/video/${match[1]}${hash ? "?h=" + hash : ""}`,
    };
  }
  if (host === "play.gumlet.io" || host === "gumlet.tv") {
    const id = path.match(/^\/(?:embed|watch)\/([a-zA-Z0-9_-]{6,100})$/)?.[1];
    if (id)
      return {
        provider: "Gumlet",
        embedUrl: `https://play.gumlet.io/embed/${id}`,
      };
  }
  return null;
}
