import Brand from "./Brand";
import { getSession } from "@/lib/session";
import Link from "next/link";
export default async function PublicNav() {
  const s = await getSession();
  return (
    <header className="mast">
      <div className="mastin">
        <Brand />
        <div className="mastactions">
          <Link href="/" className="btn ghost">
            {s ? "My dashboard" : "Sign in"}
          </Link>
        </div>
      </div>
    </header>
  );
}
