"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Radio,
  House,
  Award,
  Ellipsis,
  BookOpen,
  NotebookPen,
  ChartNoAxesColumn,
  LibraryBig,
  Files,
  Users,
  ClipboardCheck,
  Menu,
  ArrowLeftRight,
  Settings2,
  LogOut,
  X,
  PanelLeft,
  ArrowLeft,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import Brand from "./Brand";
const learner = [
  ["/learn", "Home", House],
  ["/learn/courses", "Courses", BookOpen],
  ["/learn/exams", "Exams", ClipboardCheck],
  ["/learn/results", "Results", Award],
  ["/learn/progress", "Progress", ChartNoAxesColumn],
  ["/learn/notes", "My notes", NotebookPen],
] as const;
const teacher = [
  ["/studio", "Overview", House],
  ["/studio/courses", "Courses", BookOpen],
  ["/studio/bank", "Question bank", LibraryBig],
  ["/studio/exams", "Exams", ClipboardCheck],
  ["/studio/people", "People", Users],
  ["/studio/reports", "Reports", Files],
] as const;
const live = ["/studio/monitor", "Live monitor", Radio] as const;
const studioTabs = [teacher[0], teacher[1], teacher[3], teacher[4]];

export default function AppShell({
  name,
  role,
  children,
}: {
  name: string;
  role: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const staff = ["admin", "instructor"].includes(role);
  const studio =
    staff &&
    (pathname === "/account"
      ? search.get("view") !== "learn"
      : pathname === "/studio" || pathname.startsWith("/studio/"));
  const accountHref = staff && !studio ? "/account?view=learn" : "/account";
  const links = studio
    ? role === "admin"
      ? [...teacher.slice(0, 4), live, ...teacher.slice(4)]
      : teacher
    : learner;
  useEffect(() => {
    if (role !== "student") return;
    function ping() {
      if (!document.hidden)
        void fetch("/api/presence", {
          method: "POST",
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }).catch(() => {});
    }
    ping();
    const timer = setInterval(ping, 25000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, [role]);
  const selected = links
    .slice(1)
    .find(([url]) => pathname === url || pathname.startsWith(url + "/"));
  const lesson = !studio && pathname.startsWith("/learn/") && !selected;
  const active =
    pathname === "/account"
      ? "Account"
      : lesson
        ? "Courses"
        : (selected?.[1] ?? links[0][1]);
  const [wide, setWide] = useState(true),
    [error, setError] = useState(false);
  const mobile = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    mobile.current?.close();
  }, [pathname]);
  const home = studio ? "/studio" : "/learn";
  const change = staff ? (
    <Link className="viewSwap" href={studio ? "/learn" : "/studio"}>
      <ArrowLeftRight size={17} />
      {studio ? "Student view" : "Studio"}
    </Link>
  ) : null;
  const nav = (
    <nav
      aria-label={studio ? "Studio" : "Learning"}
      className="rail-list"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) mobile.current?.close();
      }}
    >
      {links.map(([url, label, Icon]) => (
        <Link
          href={url}
          key={url}
          aria-current={active === label ? "page" : undefined}
        >
          <Icon size={22} />
          {label}
        </Link>
      ))}
      <div className="rail-foot" />
      <Link
        href={accountHref}
        aria-current={active === "Account" ? "page" : undefined}
      >
        <Settings2 size={21} />
        Account
      </Link>
      <button
        onClick={async () => {
          try {
            const result = await authClient.signOut();
            if (result.error) throw Error();
            window.location.replace("/");
          } catch {
            setError(true);
          }
        }}
      >
        <LogOut size={20} />
        Sign out
      </button>
      {error && <p role="alert">Try signing out again.</p>}
    </nav>
  );
  return (
    <div
      className={
        "desk " +
        (wide ? "rail-wide " : "") +
        (studio ? "studio-desk" : "learner-desk")
      }
    >
      <a href="#content" className="skip">
        Skip to content
      </a>
      <aside className="rail">
        <div className="rail-brand">
          <Brand href={home} />
        </div>
        {nav}
      </aside>
      <dialog
        className="phone-nav"
        ref={mobile}
        aria-label="Main menu"
        onClick={(e) => {
          if (e.target === e.currentTarget) mobile.current?.close();
        }}
      >
        <div>
          <div className="nav-title">
            <Brand href={home} />
            <button
              className="icon-action"
              aria-label="Close menu"
              onClick={() => mobile.current?.close()}
            >
              <X />
            </button>
          </div>
          {change}
          {nav}
        </div>
      </dialog>
      <header className="desk-top">
        {" "}
        <button
          className="rail-trigger"
          aria-expanded={wide}
          aria-label={wide ? "Collapse sidebar" : "Expand sidebar"}
          onClick={() => setWide(!wide)}
        >
          <PanelLeft size={22} />
        </button>
        <button
          className="icon-action phone-trigger"
          aria-label="Menu"
          onClick={() => mobile.current?.showModal()}
        >
          <Menu />
        </button>
        {lesson ? (
          <Link className="goBack" href="/learn/courses">
            <ArrowLeft size={20} />
            Back to courses
          </Link>
        ) : (
          <>
            <Brand href={home} />
            <span className="crumb">{studio ? "Studio" : "Learn"}</span>
          </>
        )}
        <div className="desk-right">
          {change}
          <Link
            className="identity"
            href={accountHref}
            aria-label="Account settings"
            aria-current={active === "Account" ? "page" : undefined}
          >
            <span>{name}</span>
            <img
              src={studio ? "/friends/pixel.webp" : "/friends/ace.webp"}
              width={42}
              height={42}
              alt=""
            />
          </Link>
        </div>
      </header>
      <nav
        className="learn-tabs"
        aria-label={studio ? "Studio navigation" : "Student navigation"}
      >
        {(studio ? studioTabs : learner).map(([url, label, Icon]) => (
          <Link
            href={url}
            key={url}
            aria-current={active === label ? "page" : undefined}
            onClick={(e) => {
              if (
                pathname === url &&
                !location.search &&
                !location.hash &&
                !e.metaKey &&
                !e.ctrlKey &&
                !e.shiftKey &&
                !e.altKey
              ) {
                e.preventDefault();
                window.scrollTo(0, 0);
              }
            }}
          >
            <span>
              <Icon size={22} aria-hidden="true" />
            </span>
            {label === "My notes"
              ? "Notes"
              : label === "Overview"
                ? "Home"
                : label}
          </Link>
        ))}
        {studio && (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-current={
              active === "Question bank" ||
              active === "Reports" ||
              active === "Live monitor"
                ? "true"
                : undefined
            }
            onClick={() => mobile.current?.showModal()}
          >
            <span>
              <Ellipsis size={22} aria-hidden="true" />
            </span>
            More
          </button>
        )}
      </nav>
      <main className="main" id="content">
        {children}
      </main>
    </div>
  );
}
