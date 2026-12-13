"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import {
  BookOpen,
  LayoutDashboard,
  Users,
  LibraryBig,
  NotebookPen,
  LogOut,
  ArrowLeftRight,
  Menu,
  X,
  FileCheck2,
  Compass,
  ChevronDown,
  LockKeyhole,
} from "lucide-react";
import Brand from "./Brand";
import { authClient } from "@/lib/auth-client";
const studioLinks = [
  ["/studio", "Overview", LayoutDashboard],
  ["/studio/courses", "Courses", BookOpen],
  ["/studio/bank", "Question bank", LibraryBig],
  ["/studio/exams", "Exams", FileCheck2],
  ["/studio/people", "People", Users],
] as const;
const learningLinks = [
  ["/learn", "My learning", BookOpen],
  ["/learn/exams", "Exams", FileCheck2],
  ["/learn/notes", "My notes", NotebookPen],
  ["/courses", "Catalog", Compass],
] as const;
export default function AppShell({
  who,
  role,
  area,
  children,
}: {
  who: string;
  role: string;
  area: "studio" | "learn";
  children: React.ReactNode;
}) {
  const studio = area === "studio";
  const staff = ["admin", "instructor"].includes(role);
  const pathname = usePathname();
  const [open, setOpen] = useState("");
  const header = useRef<HTMLElement>(null);
  const [error, setError] = useState(false);
  const links = studio ? studioLinks : learningLinks;
  const [name, detail] = who.split(" · ");
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
  const active = links
    .slice()
    .reverse()
    .find(([url]) => pathname === url || pathname.startsWith(url + "/"))?.[0];
  useEffect(() => {
    setOpen("");
  }, [pathname]);
  useEffect(() => {
    function blur(e: Event) {
      if (!header.current?.contains(e.target as Node)) setOpen("");
    }
    document.addEventListener("pointerdown", blur);
    document.addEventListener("focusin", blur);
    return () => {
      document.removeEventListener("pointerdown", blur);
      document.removeEventListener("focusin", blur);
    };
  }, []);
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header
        className="mast"
        ref={header}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen("");
        }}
      >
        <div className="mastin">
          <Brand href={studio ? "/studio" : "/learn"} />
          <nav
            className={open === "nav" ? "primary expanded" : "primary"}
            aria-label={studio ? "Studio" : "Learning"}
          >
            {links.map(([url, label, Icon]) => (
              <Link
                key={url}
                href={url}
                aria-current={active === url ? "page" : undefined}
                onClick={() => setOpen("")}
              >
                <Icon size={17} />
                {label}
              </Link>
            ))}
          </nav>
          <div className="mastactions">
            {staff && (
              <Link
                className="switcher"
                href={studio ? "/learn" : "/studio"}
                title={studio ? "Student view" : "Studio"}
              >
                <ArrowLeftRight size={17} />
                <span>{studio ? "Student view" : "Studio"}</span>
              </Link>
            )}
            <button
              className="account"
              aria-label="Account"
              aria-expanded={open === "account"}
              onClick={() => setOpen(open === "account" ? "" : "account")}
            >
              <b>{initials}</b>
              <ChevronDown size={15} />
            </button>
            <button
              className="iconbtn navtoggle"
              aria-label="Menu"
              aria-expanded={open === "nav"}
              onClick={() => setOpen(open === "nav" ? "" : "nav")}
            >
              {open === "nav" ? <X /> : <Menu />}
            </button>
            {open === "account" && (
              <div className="popover">
                <strong>{name}</strong>
                <small>{detail}</small>
                <Link href="/account">
                  <LockKeyhole size={17} />
                  Change password
                </Link>
                <button
                  onClick={async () => {
                    try {
                      const r = await authClient.signOut();
                      if (r.error) throw Error();
                      location.assign("/");
                    } catch {
                      setError(true);
                    }
                  }}
                >
                  <LogOut size={17} />
                  Sign out
                </button>
                {error && <p role="alert">Couldn’t sign out. Try again.</p>}
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="main" id="content">
        {children}
      </main>
    </>
  );
}
