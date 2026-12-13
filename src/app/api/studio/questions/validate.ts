import { AuthError } from "@/lib/session";

const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();
function ids(list: unknown) {
  if (
    !Array.isArray(list) ||
    list.length < 2 ||
    list.length > 100 ||
    !list.every((o) => text(o?.id) && text(o?.text))
  ) {
    throw new AuthError("Enter between two and 100 items with text.", 422);
  }
  const values = new Set<string>(list.map((o) => o.id));
  if (values.size !== list.length) throw new AuthError("Remove duplicate items.", 422);
  return values;
}

export function validateQuestion(
  type: string,
  options: Record<string, unknown>,
  answer: Record<string, unknown>,
) {
  if (!options || typeof options !== "object" || !answer || typeof answer !== "object")
    throw new AuthError("Add the options and correct answer.", 422);
  switch (type) {
    case "single_choice":
      if (text(answer.choice) && ids(options.choices).has(answer.choice)) return;
      break;
    case "multi_choice": {
      const values = ids(options.choices),
        keys = answer.choices;
      if (
        Array.isArray(keys) &&
        keys.length >= 2 &&
        keys.length === new Set(keys).size &&
        keys.every((k) => values.has(k)) &&
        (options.select == null || options.select === keys.length)
      )
        return;
      break;
    }
    case "true_false":
      if (typeof answer.value === "boolean") return;
      break;
    case "fill_blank":
      if (
        Array.isArray(answer.accept) &&
        answer.accept.length &&
        answer.accept.every((s) => text(s) && s.length <= 2000)
      )
        return;
      break;
    case "drag_order": {
      const items = ids(options.items),
        order = answer.order;
      if (
        Array.isArray(order) &&
        order.length === items.size &&
        new Set(order).size === items.size &&
        order.every((k) => items.has(k))
      )
        return;
      break;
    }
    case "drag_match": {
      const left = ids(options.left),
        right = ids(options.right),
        pairs = answer.pairs;
      if (
        pairs &&
        typeof pairs === "object" &&
        !Array.isArray(pairs) &&
        Object.keys(pairs).length === left.size &&
        Object.entries(pairs).every(([k, v]) => left.has(k) && right.has(v))
      )
        return;
      break;
    }
  }
  throw new AuthError("Check that the correct answer matches the available options.", 422);
}
