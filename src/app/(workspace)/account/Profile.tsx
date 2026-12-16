"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Mail, UserRound, Phone } from "lucide-react";
import Editor from "@/components/studio/StudioPanel";
import "@/app/(workspace)/studio/bank/author.css";
import type { readProfile } from "@/services/profile";
export default function Profile({
  profile,
  contact,
  pending,
  prompt,
}: {
  contact?: string | null;
  pending: string | null;
  prompt: boolean;
  profile: Awaited<ReturnType<typeof readProfile>>;
}) {
  const [editing, setEditing] = useState(prompt);
  const [localDraft, setDraft] = useState<string | null | undefined>();
  const draft = localDraft === undefined ? pending : localDraft;
  const [sent, setSent] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  function closeEmail() {
    setEditing(false);
    setSent("");
    if (prompt) router.replace("/account");
  }
  async function changeEmail(fields: FormData) {
    const email = sent || String(fields.get("personal")).trim();
    const later = !sent && fields.get("intent") === "later";
    const reply = await fetch("/api/account/personal-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: sent ? "verify" : later ? "save" : "request",
        email,
        code: fields.get("code"),
        password: fields.get("password"),
      }),
    });
    if (!reply.ok) {
      if (!sent) { setDraft(undefined); router.refresh(); }
      throw new Error(
        (await reply.json().catch(() => null))?.error || "Please try again.",
      );
    }
    if (!sent) {
      setDraft(email.toLowerCase());
      if (later) {
        closeEmail();
        router.refresh();
        return;
      }
      setSent(email);
      return;
    }
    closeEmail();
    setDraft(null);
    setConfirmed(true);
    router.refresh();
  }
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const router = useRouter();
  async function save(fields: FormData) {
    const res = await fetch("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: fields.get("name"),
        phone: fields.get("phone"),
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(
        data?.error || "Could not save your profile. Please try again.",
      );
    }
    setOpen(false);
    setSaved(true);
    router.refresh();
  }
  return (
    <section aria-labelledby="account-title" className="profile-details">
      <div className="shelf-title">
        <h1 id="account-title">Account</h1>
        <button
          type="button"
          aria-label="Edit profile"
          title="Edit profile"
          className="edit-symbol"
          onClick={() => {
            setSaved(false);
            setOpen(true);
          }}
        >
          <Pencil size={18} />
        </button>
      </div>
      <dl>
        <div>
          <dt>
            <UserRound size={18} />
            Name
          </dt>
          <dd>{profile.name}</dd>
        </div>
        <div>
          <dt>
            <UserRound size={18} />
            Username
          </dt>
          <dd>{profile.username}</dd>
        </div>
        {contact !== undefined && (
          <div>
            <dt>
              <Mail size={18} />
              Personal email
            </dt>
            <dd>
              {contact && <div>{contact} <span className="tag ok">Verified</span></div>}
              {!contact && !draft && "Not added"}
              {draft && (
                <div style={{ overflowWrap: "anywhere" }}>
                  {draft} <span className="tag">Unverified</span>
                </div>
              )}
              <p className="mut">
                {draft && contact
                  ? "Your verified email stays active until you verify the new one."
                  : "Only verified addresses receive password resets and exam reports."}
              </p>
              <button
                type="button"
                className="btn small ghost"
                onClick={() => {
                  setConfirmed(false);
                  setEditing(true);
                }}
              >
                {draft ? "Verify or edit email" : contact ? "Change personal email" : "Add personal email"}
              </button>
            </dd>
          </div>
        )}
        <div>
          <dt>
            <Phone size={18} />
            Phone number
          </dt>
          <dd>{profile.phone || "Not added"}</dd>
        </div>
      </dl>
      {confirmed && (
        <p role="status">
          Personal email verified. Your username hasn’t changed.
        </p>
      )}
      {editing && (
        <Editor
          key={sent || "request"}
          title={sent ? "Verify personal email" : draft ? "Personal email" : "Add personal email"}
          action={sent ? "Verify and save" : "Send verification code"}
          close={closeEmail}
          save={changeEmail}
        >
          {sent ? (
            <>
              <p role="status" style={{ overflowWrap: "anywhere" }}>
                Address saved. Enter the six-digit code sent to <strong>{sent}</strong>. It
                expires in 10 minutes.
              </p>
              <label>
                Verification code
                <input
                  className="input"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                />
              </label>
              <label>
                Current LMS password
                <input
                  type="password"
                  className="input"
                  name="password"
                  autoComplete="current-password"
                  maxLength={128}
                  required
                />
              </label>
              <button
                className="btn small ghost"
                type="button"
                onClick={() => setSent("")}
              >
                Change address or request a new code
              </button>
              <button type="button" className="btn small ghost" onClick={closeEmail}>Verify later</button>
            </>
          ) : (
            <>
              <p>
                {prompt ? "Password saved. " : ""}Your username stays the same. Add an inbox you can open for password resets and
                exam reports.
              </p>
              <label>
                Personal email
                <input
                  className="input"
                  type="email"
                  autoComplete="email"
                  name="personal"
                  defaultValue={draft ?? ""}
                  required
                  maxLength={254}
                  placeholder="you@example.com"
                />
              </label>
              <p className="mut">
                Send a code now, or save this address and verify it later from Account.
              </p>
              <button className="btn ghost small" type="submit" name="intent" value="later">
                Save and verify later
              </button>
            </>
          )}
        </Editor>
      )}
      {saved && (
        <span role="status" className="tag ok">
          Profile saved
        </span>
      )}
      {open && (
        <Editor
          title="Edit profile"
          action="Save changes"
          close={() => setOpen(false)}
          save={save}
        >
          <label>
            Name
            <input
              className="input"
              name="name"
              required
              autoComplete="name"
              maxLength={120}
              defaultValue={profile.name}
            />
          </label>
          <label>
            Username
            <input
              type="text"
              className="input"
              readOnly
              value={profile.username}
              aria-describedby="email-help"
            />
          </label>
          <p id="email-help" className="mut">
            Contact your administrator to change your username.
          </p>
          <label>
            Phone number
            <input
              name="phone"
              type="tel"
              className="input"
              autoComplete="tel"
              maxLength={32}
              defaultValue={profile.phone}
              aria-describedby="phone-help"
            />
          </label>
          <p id="phone-help" className="mut">
            Optional. Include your country code for international numbers.
          </p>
        </Editor>
      )}
    </section>
  );
}
