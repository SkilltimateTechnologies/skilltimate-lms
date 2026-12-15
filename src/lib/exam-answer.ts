import type { getResult } from "@/services/exams";

type Review = Awaited<ReturnType<typeof getResult>>["review"][number];
export function describe(q: Review, value: Record<string, unknown> | null) {
  if (!value) return "Not answered";
  const list = (name: string) =>
    (q.options[name] ?? []) as { id: string; text: string }[];
  const text = (name: string, id: unknown) =>
    list(name).find((item) => item.id === id)?.text || "No selection";
  switch (q.type) {
    case "single_choice":
      return text("choices", value.choice);
    case "multi_choice":
      return Array.isArray(value.choices) && value.choices.length
        ? value.choices.map((v) => text("choices", v)).join("; ")
        : "Not answered";
    case "drag_order":
      return Array.isArray(value.order)
        ? value.order.map((v, i) => `${i + 1}. ${text("items", v)}`).join("\n")
        : "Not answered";
    case "drag_match":
      return list("left")
        .map(
          (l) =>
            `${l.text}: ${text("right", (value.pairs as Record<string, string>)?.[l.id])}`,
        )
        .join("\n");
    case "true_false":
      return value.value ? "True" : "False";
    case "fill_blank":
      return Array.isArray(value.accept)
        ? value.accept.join(" or ")
        : String(value.text ?? "").trim() || "Not answered";
  }
}
