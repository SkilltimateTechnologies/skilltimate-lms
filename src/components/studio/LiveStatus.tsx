import { Radio } from "lucide-react";
export default function LiveStatus({ label = "Live" }: { label?: string }) {
  return (
    <span className="live-symbol" role="img" aria-label={label} title={label}>
      <Radio aria-hidden="true" size={21} strokeWidth={2.3} />
    </span>
  );
}
