# Skilltimate Learn

A video-first course studio, private study notebook and assessment app for Skilltimate. See `PRODUCT.md`, `design.md` and `ARCHITECTURE.md` for scope and trade-offs.

## Run the existing local install

Use Node 26. From `C:\skilltimate-lms` run `npm ci` when the lockfile changes, then `npm run dev`. Open `http://localhost:3000` (the host must match `BETTER_AUTH_URL`). For the compiled local app run `npm run build` then `npm run preview`. `npm start` is the host start command and may expose the service on the network. Do not run the development and preview servers on the same port.

**Live data:** the configured localhost instance connects to the same Turso database as Railway. Changes made on localhost are real. Keep `BETTER_AUTH_URL` on localhost and use an independent auth secret. Do not copy `.env.example`, reset, seed or schema-push a populated database. Use only isolated SQLite fixtures for automated tests. After 0001, apply the checked-in migrations in order: `drizzle/0002_exam_audience.sql`, `drizzle/0003_course_projects.sql`, then `drizzle/0004_student_password_setup.sql`, once per database. The last migration adds a completion marker, not a credential. Students without that marker must replace their temporary password and sign back in. In Studio → People, only an administrator can use the key beside a student to issue a one-time display of a new temporary password. Share it privately; resetting revokes sessions and clears the marker. Admins and instructors change their own passwords in Account. The sample has no default password and the HTTP setup route has been removed. Store developer secrets and login files outside the repo. A fresh deployment needs its own stable secret, primary origin, database, schema and separately provisioned first admin. Do not promote a user by email alone.

## Student activation and Forgot password

The shared first-login phrase is only a shortcut to an email check. It is not stored as a student credential, never issues a session, and cannot open a course. The same login form includes **Forgot password?** for students. Both require a registered inbox, a single-use six-digit code and a new personal password. They do not create accounts or reset staff logins. Existing individual temporary credentials and administrator-assisted resets remain available. A successful password update invalidates all old sessions. No bulk credential rewrite is required.

Both email workflows require a working server-side sender. Check the provider before inviting students. Without email, students can still ask an administrator for a unique temporary login (if mandatory email setup is off). When a sender is configured, **Add student** can use the default onboarding flow; its internal random password is not disclosed. Keep the sender secret out of Git.

### Email configuration

Set `LMS_EMAIL_SETUP=required`, `ZAVUDEV_API_KEY` (server only) and `ZAVU_EMAIL_FROM` (active Zavu v2 email address) in the target environment. Never use a dashboard password or expose these values to the client. Leave the feature off until the sender and email quota have been checked. Test on a controlled account before enabling in production. Do not use shared passwords.

After a temporary login, **Send code** sends only to the student’s registered address. The six-digit code expires after ten minutes or five incorrect attempts. Reissuing a code, resetting the password, or finishing setup invalidates the previous proof. A student can request one message per minute, up to five per rolling hour (1,000 overall per hour). The setting controls additional verification for individual temporary logins. First-login phrase and Forgot password always require inbox verification. Anonymous code requests are processed after the response and never disclose whether a student was found. If required, missing settings and provider errors block setup. Uses the existing verification and activity tables. Pending students are not automatically notified when you enable it.

## Try it

- Sign in as an admin. **New course** → set a title and course code. The slug is generated automatically. Drafts are hidden from students. Use **Import videos** to paste spreadsheet cells or upload CSV/TSV. Preview, fix any issues, and import. Module names group rows in order. You can also add individual lessons, reading, resources and projects. Use Preview, then publish. Changes to an already published course are visible immediately. Unpublish to hide it before extensive editing.
- **Studio → Courses → open a course → Add project** attaches a source ZIP (up to 2 MB, 500 entries, 16 MB extracted) and plain-text run instructions. Only upload reviewed code without secrets. Students use Projects from a lesson to download and run the code locally, never on the LMS server. Archive validation is not malware scanning. Remove attached projects before deleting an empty course.
- **Give access** in People, a Studio course card or its editor assigns one student, a batch or all current students. Bulk grants require confirming the current roster. Existing active grants are preserved. This does not publish a draft, change batch memberships or automatically grant access to later joiners. **Info requests** lists student inquiries.
- **Admin → Student view** includes drafts and published courses, projects and exams without grants or batch membership. Use a ready exam with live questions. Admin test papers keep the normal timing rules but do not update question statistics or lock the exam editor. Personal progress and test reports belong to the signed-in account.
- **Question bank** → open a named bank or choose **New bank**. Each bank has a dedicated page to add, edit, import and publish questions. **Build an exam** starts with that bank selected. **Exams** → **New exam** or the edit pencil opens a full page. Choose a course and question bank. **Assign to** controls visibility: Everyone (all signed-in students), a specific batch, or students with course access (the default for existing exams). A direct exam assignment does not grant access to the linked course. Both must be published. Audience changes apply to attempts and reports immediately. Check live questions across banks and use **Selected** to review the paper. Save to apply it to future starts and retakes, never an existing attempt. Older exams keep their random draws until you select specific questions. Replace any retired selections before starting a new paper. Set a duration of 1–1440 whole minutes for either mode. Practice allows answer checks; mock feedback waits until submission. Students can submit immediately from Review or Finish. Otherwise, saved answers are scored automatically at the server deadline. Duration edits apply to future attempts only. Students can flag, review, submit, see explanations and retry. Scores are internal practice scores, not official exam results.
- **Student view** is a staff preview with broad access. Use a separate browser profile with the student login to check actual access. Open a lesson to read, use private notes or play embedded video. Completion is explicit. Resume time depends on the hosted player reporting playback events. The course open button chooses the last unfinished lesson or the first gap. Choose **My notes** to search saved notes.

## Import format

Upload UTF-8 CSV/TSV or paste cells. Use one row per lesson. First three columns required. A header allows names instead of positional extras. Quote multiline cells in CSV. Up to 500 rows and 2 MB per import. Multiple smaller batches are fine. The preview and the server both validate; the server commits each import as one transaction.

```csv
module,title,url,duration,description,transcript,resourceTitle,resourceUrl
Introduction,Language models,https://youtu.be/LPZh9BOjkQs,,,,,
```

Use HTTPS YouTube, Vimeo or Gumlet player links and only share content you are entitled to embed. Upload video to the hosting service, not this server. Enable embedding for the final domain. Validate actual playback using a signed-out video-provider session. The included AI-LAB sample uses public 3Blue1Brown videos and original exercises. To take it out of the catalog, open Courses → How language models work → Unpublish. `scripts/sample.ts` refuses non-local and nonempty catalogs and requires the local walkthrough accounts.

## Verify

`npm run typecheck`, `npm test`, `npm run build`, `npm audit --omit=dev`. Tests use isolated databases. Before writing to any hosted deployment, confirm its target, create a provider backup and rehearse a restore. Never upload this machine’s local database or copy its `.env` to source control. See the architecture note for remaining production checks.