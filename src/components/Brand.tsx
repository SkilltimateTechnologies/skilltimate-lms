import Link from "next/link";
export default function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand">
      <img alt="Skilltimate" src="/brand/logo.png" width="135" height="31" />
      <span>Learn</span>
    </Link>
  );
}
