import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
export function md(src: string): string {
  return sanitizeHtml(
    marked.parse(src || "", { async: false, gfm: true, breaks: true }),
    {
      allowedSchemes: ["https", "mailto"],
      allowProtocolRelative: false,
      allowedAttributes: { a: ["href", "title"] },
    },
  );
}
