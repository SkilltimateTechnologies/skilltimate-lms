# ADR 01 — one application, external video hosting

**Decision:** retain the existing SQL database, authenticated users and exam records model. Use a modular Next application with server-rendered course and progress read models, client islands for player/editor/runner and authenticated route handlers for mutations. An additional media pipeline or second database would complicate enrolment and importing without improving playback.

```text
Learner / author browser ────────> Next.js + Better Auth
      │                                  │ session + role checks
      │                                  ├─ Course editor → CSV validation → transaction
      │                                  ├─ Enrollment → access + publication checks
      │                                  ├─ Classroom → outline / one lesson / own notes
      │                                  └─ Exam runner → frozen attempts → grades
      │                                         │
      │                                   Drizzle + libSQL
      └─ allowlisted embed ──> video provider (media, player, captions)
```

Access: an admin or instructor can edit and preview courses. Learners need a published course and a valid grant unless it is open. Grant access by inviting the class, assigning an existing student or enrolling registered students from a spreadsheet. The provider link, not iframe markup, is stored. Playback position relies on player events; explicit completion is authoritative and cannot be undone by a later playback update. Notes are scoped to the session and lesson. Only the selected lesson body is loaded in the player. YouTube, Vimeo and Gumlet remain responsible for streaming, consent settings, captions, domain allowlists and preventing third-party reuse. This build does not issue signed video tokens or upload media to provider accounts.

Operations: keep DATABASE_URL unchanged across upgrades unless a separate migration is intended. Database backups contain user data and authentication records: restrict access, encrypt off-device and rehearse restore. A local backup does not back up third-party video assets. Set the canonical HTTPS origin, private database credentials, persistent storage, a strong auth secret, external media restrictions, email verification/recovery and monitoring before a public rollout. Never put an auth secret in a setup URL. No web-accessible database bootstrap.

## Interaction references
- Thinkific Content Uploader: https://support.thinkific.com/hc/en-us/articles/360030373034-Content-Uploader — adapt bulk authoring to hosted links.
- Udemy notes: https://support.udemy.com/hc/en-us/articles/360038492834-How-to-create-and-use-notes-on-a-browser — let students take private notes next to the lesson.
- Canvas modules: https://community.instructure.com/en/en/kb/articles/662761-what-are-modules — keep module order visible.
- Gumlet: https://docs.gumlet.com/video/embed-stream — use the hosted embed, never arbitrary HTML.
