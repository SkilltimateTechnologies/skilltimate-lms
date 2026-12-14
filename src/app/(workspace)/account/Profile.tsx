"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Mail, UserRound, Phone } from "lucide-react";
import Editor from "@/components/studio/StudioPanel";
import "@/app/(workspace)/studio/bank/author.css";
import type { readProfile } from "@/services/profile";
export default function Profile({
  profile,
}: {
  profile: Awaited<ReturnType<typeof readProfile>>;
}) {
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
            <Mail size={18} />
            Email address
          </dt>
          <dd>{profile.email}</dd>
        </div>
        <div>
          <dt>
            <Phone size={18} />
            Phone number
          </dt>
          <dd>{profile.phone || "Not added"}</dd>
        </div>
      </dl>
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
            Email address
            <input
              type="email"
              className="input"
              readOnly
              value={profile.email}
              aria-describedby="email-help"
            />
          </label>
          <p id="email-help" className="mut">
            Contact your administrator to change your sign-in email.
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
