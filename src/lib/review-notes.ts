// Keep examples inside the existing Markdown explanation so older clients also show them.
export function reviewNotes(markdown = "") {
  const m = /(?:^|\n)\s*(?:\*\*)?(?:simple )?example:(?:\*\*)?\s*/i.exec(
    markdown,
  );
  return m
    ? {
        explanation: markdown.slice(0, m.index).trim(),
        example: markdown.slice(m.index + m[0].length).trim(),
      }
    : { explanation: markdown.trim(), example: "" };
}
export function joinReviewNotes(explanation: string, example: string) {
  return [
    explanation.trim(),
    example.trim() && `**Example:** ${example.trim()}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
