# Skilltimate Exams · client plan and release checklist

Students sign into Learn, choose Exams and get one Windows download. Their browser must not receive exam cards, questions, responses or reports, including direct and API links. Staff keep Studio authoring, reports and administrator previews. In the client the same identities, assignments, Practice and Mock attempts, autosave, deadlines, scoring, history and retakes apply. No second data store or migration.

```
Student browser → authenticated download → Windows x64 client
Student client → dedicated sign-in → assigned exams → attempt → report
Staff → Studio → same exam services → same LMS database
```

Decision: use a native Windows host and Evergreen WebView2 instead of shipping an extra Chromium runtime. Reuse the LMS renderer over HTTPS with no native bridge. Start with an online Windows x64 portable build; no Mac/mobile runner. Use full-screen exam-only mode after login. Cover the content on loss of focus; the clock continues. Keep a visible exit and the Windows emergency controls. No camera, key logging, software inventory or OS modifications. This is not a managed operating-system kiosk or proof of an unmodified device.

Acceptance: inspect the download at 320, 390 and desktop widths; confirm anonymous denial, browser denial for every attempts route and direct page, session/key separation, assigned versus restricted content, login, resume, grading, results, staff visibility and safe exit in an isolated build. No live roster changes or production deployment as part of local QA.
