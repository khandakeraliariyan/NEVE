# NEVE backend

How the NEVE API works: where the code lives, how a request flows through
it, who may call what, the data model, AI calls, jobs and scripts. For the
pages see [FRONTEND.md](FRONTEND.md); for a click-through of every feature
see [TESTING.md](TESTING.md).

The API is part of the Next.js app in `web/`: there is no separate server.
Every endpoint is under `/api/v1` on the same origin as the pages. All paths
below are inside `web/src/` unless they start with `web/`.

## Stack

| Part | Used for |
|---|---|
| Next.js 16 route handlers | Entry points for every API area |
| A small Express-style layer (`server/http/`) | `Router()`, `(req, res, next)` middleware and controllers |
| MongoDB with Mongoose 9 | Data |
| Firebase Admin | Checking renter and landlord ID tokens |
| JSON Web Tokens and scrypt | Admin password sign-in and session cookie |
| Zod | Input validation and AI output schemas |
| Cloudflare R2 (S3 API) | Private files, signed upload and download links, backups |
| Claude (Anthropic API) | All AI features |
| Tesseract.js, pdf.js, sharp, canvas | OCR and text from uploaded documents, image handling |

## Folder layout

```
src/
├── app/api/v1/<area>/[[...path]]/route.js   One route file per area (43)
├── app/api/[...path]/route.js               JSON 404 for unknown areas
├── instrumentation.js                       Starts the DB connection and jobs on a normal server
└── server/
    ├── http/          router.js, route.js (apiRoutes, error handling, headers), request.js, response.js
    ├── middleware/    auth, roles and permissions, validation, rate limits, form bodies
    ├── controllers/   Read the request, check access to the record, call services, answer
    ├── services/      Business logic (AI, risk, Copilot, evidence, notifications, jobs …)
    ├── models/        Mongoose schemas
    ├── validators/    Zod schemas for request bodies
    ├── config/        env.js (validated settings), database, Firebase, R2, fonts
    ├── constants/     Shared constants (property types)
    └── utils/         Small helpers
web/scripts/           Command-line scripts (admin, imports, seeding, backups, migration)
web/test/              Unit tests (node:test)
web/eval/              AI evaluation datasets and runner
```

## How a request is handled

Example: `PATCH /api/v1/reviews/abc123` from a signed-in renter.

1. **Next.js picks the route file** from the URL folder:
   `app/api/v1/reviews/[[...path]]/route.js`.
2. **The route file finds the endpoint.** `apiRoutes()` compares method and
   path with the routes in the order they were declared; the first match wins,
   so `/mine` must come before `/:id`. No match gives a JSON 404.
3. **Shared steps run for every endpoint** (`route()` in `server/http/route.js`):
   - API security headers (strict Content-Security-Policy, `nosniff`, HSTS, no framing);
   - the general rate limit (`API_RATE_LIMIT` per IP per 15 minutes, default 100);
   - the database connection (reused while warm) and platform settings, or `503` if the database is down;
   - JSON body parsing up to 1 MB (`400` for bad JSON, `413` if too big).
4. **The route's middleware runs in order**, for example `authenticateUser`,
   then `allowRoles("renter")`. Each calls `next()` or answers `401`/`403`.
5. **The controller** loads the record, checks this caller may touch it,
   calls a service and answers `res.status(200).json({ success: true, … })`.
6. **Errors** (`next(error)`, a throw or a rejected promise) reach one error
   handler. A `4xx` set on the error (`error.status = 422`) is returned as
   `{ success: false, message }`. Anything else becomes a `500` with a generic
   message, is saved as a `SystemError` (Admin → System errors), and never
   shows a stack trace to the client.

### A route file

```js
// app/api/v1/admin/ai-oversight/[[...path]]/route.js
const router = Router();

router.use(authenticateUser, allowRoles("admin"));   // applies to every route below

router.get("/copilot/reports", listReportedAnswers);
router.patch("/copilot/reports/:conversationId/:messageId", reviewReportedAnswer);
router.get("/copilot/quality", copilotQualitySummary);

const handler = apiRoutes([{ prefix: "/api/v1/admin/ai-oversight", router }]);

export const dynamic = "force-dynamic";   // never cache API responses
export const maxDuration = 300;           // seconds, on Vercel
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const HEAD = handler;
```

- Paths are relative to the prefix; `:name` becomes `req.params.name`.
- A mount can add middleware for the whole file:
  `apiRoutes([{ prefix: "/api/v1/auth", middleware: [authLimiter], router }])`.
- Route files export only handlers and route settings, never `export default`
  (`test/routes.test.js` checks this).

Inside a controller, `req` has `method`, `headers`, `params`, `query`, `body`,
`ip`, `get(name)`, `user` (from the token) and `neveUser` (the database user).
`res` supports `status`, `json`, `send`, `set`, `type`, `redirect`, `cookie`,
`clearCookie` and `end` (for PDFs: `res.set("Content-Type", "application/pdf"); res.end(buffer)`).

## Authentication and roles

There are three roles: **renter**, **landlord** and **admin**.

| Who | Sign-in | What the API receives |
|---|---|---|
| Renter, landlord | Firebase (email/password or Google) | `Authorization: Bearer <Firebase ID token>` |
| Admin | `POST /auth/admin/login` with email and password (scrypt hash, at least 12 characters) | An httpOnly session cookie (JWT signed with `ADMIN_JWT_SECRET`) plus the `X-Neve-Admin: 1` header |

The admin header doubles as CSRF protection: another site can't add it
without a CORS preflight, and the API never answers preflights. Admins can't
use Firebase sign-in, and renters and landlords can't use the admin portal.

### Middleware

| Middleware | File | What it does |
|---|---|---|
| `authenticateUser` | `auth.middleware.js` | Requires a valid Firebase token or admin cookie. Sets `req.user`. |
| `allowRoles(...roles)` | `role.middleware.js` | Loads the user (current role, active, session not revoked) and allows only the listed roles. Sets `req.neveUser`. |
| `allowSuspendedRoles(...roles)` | `role.middleware.js` | As above, but suspended users get through (to appeal). |
| `requirePermission(check, message)` | `role.middleware.js` | `403 PERMISSION_DISABLED` when an admin has switched a feature off in settings (for example Legal Copilot per role). |
| `validateRequest(schema)` | `validateRequest.js` | Checks `{ body, params, query }` with Zod; result in `req.validated`, or `400` with field errors. |
| `authLimiter` (20), `userLimiter` (20), `uploadLimiter` (120), `extractionLimiter` (10), `copilotLimiter` (40), `aiRankingLimiter` (10), `thumbnailLimiter` | `rateLimit.middleware.js` | Extra per-IP limits per 15 minutes for sensitive or costly endpoints. All but `thumbnailLimiter` are created with `{ shared: true }` and count in MongoDB (`RateLimitCounter`, removed by a TTL index when the window ends), so every instance shares one budget; they count per instance while the database is unreachable. |
| `urlencodedBody()` | `formBody.middleware.js` | Parses HTML form posts (one-click email unsubscribe). |

### Record-level access

A role check is never enough on its own. Controllers also check the record:

- **Agreements**: only the agreement's renter and landlord
  (`findAccessibleAgreement`, `canManageAgreement` in
  `services/tenancyAgreement.service.js`).
- **Dispute cases**: only the parties of the case's agreement
  (`findCaseForUser` in `services/tenancyCase.service.js`). Case statements
  stay private to their author until shared.
- **Listings**: only the owning landlord edits a listing
  (`services/propertyAccess.service.js`).
- **Files**: the uploader, the agreement's parties for tenancy evidence, the
  listing owner for listing media, and admins for legal-source documents.
- A record the caller can't see answers **404**, so its existence isn't revealed.

### Legal sources

Admins run the whole workflow (`TRANSITIONS` in `services/legalSource.service.js`):

```
draft ──submit──▶ in_review ──approve──▶ approved ──retire──▶ retired
  ▲                  │  └──reject──▶ rejected
  └─request_changes──┘
```

The admin who created a source can't approve it, so approval always needs a
second admin. Only approved versions are used by Legal Copilot, the legal
library and contract-risk references; one approved version per source is
enforced by a unique index.

## API areas

296 endpoints in 43 route files (plus the catch-all 404). All paths are under `/api/v1`.

| Area | Who | What it covers |
|---|---|---|
| `health` | Public | `GET /health`, `GET /health/status` (database, Firebase, storage, AI checks; no secrets) |
| `platform` | Public | Announcement, support email, privacy policy |
| `auth` | Signed in / admin login | `GET /auth/me`, admin login, logout and setup |
| `users` | Renter, landlord (some admin) | Profile, photo, sessions, login history, appeals, favourites, recently viewed, public profiles |
| `verification` | Renter, landlord | Email sync, identity and ownership requests |
| `privacy` | Renter, landlord, admin | Data export, account deletion, document deletion requests |
| `notifications` | Signed in | List, unread count, read, preferences, email unsubscribe |
| `uploads` | Signed in | Presign, complete and signed access URLs for private files (R2) |
| `properties` | Public / landlord | Search, browse, details, costs, nearby, travel times, compare; landlord create, edit, status |
| `property-images`, `property-trust`, `property-reports`, `nearby-places`, `duplicate-listings`, `listing-consistency`, `evidence-graph` (listing claims) | Mixed | Listing photos, trust signals, reports, map data, duplicate checks, listing warnings, claims |
| `reviews`, `review-moderation` | Renter / landlord / admin | Reviews, landlord replies, review reports |
| `saved-properties`, `saved-searches`, `renter-preferences`, `recommendations`, `matching` | Renter | Saved homes and searches, preferences, matches and AI ranking |
| `inquiries`, `viewings` | Renter, landlord | Inquiry threads; viewing requests, confirm, reschedule, complete |
| `landlord/dashboard` | Landlord | Portfolio and performance |
| `tenancy` (72 endpoints) | Renter, landlord | Agreements, invitations, clauses and AI extraction, obligations, payments, documents, condition reports, maintenance, evidence links and graph, integrity, evidence report, legal links and suggestions, clause rewrites, risk analysis, compliance, Risk Sentinel, dispute cases |
| `copilot` | Renter, landlord (switchable per role) | Conversations, questions, exports, cited sections, reporting answers |
| `legal-sources` | Public | Approved sources, jurisdictions, law search (Legal library) |
| `admin` | Admin | Platform settings and email templates |
| `admin/dashboard`, `admin/users`, `admin/verifications`, `admin/moderation`, `admin/privacy`, `admin/security`, `admin/system`, `admin/audit-logs` | Admin | Overview, users and staff, appeals, verification queue, moderation, privacy requests, incidents, jobs, errors, deliveries, audit log |
| `admin/legal-sources` | Admin | Source workflow, flags, outdated citations |
| `admin/ai-oversight`, `admin/ai-evaluations` | Admin | Reported Copilot answers and quality; evaluation runs |
| `cron/[task]` | Vercel Cron with `CRON_SECRET` | Runs the background jobs where there are no timers |

To list every endpoint, see `test/routes.test.js`, which loads them all and
checks the total.

## Data model

Mongoose models live in `server/models/` and are registered with
`defineModel()`, once per process. Restart `npm run dev` after changing a schema.

| Area | Models |
|---|---|
| Users and access | `User`, `VerificationRequest`, `AccountAppeal`, `SecurityIncident`, `SensitiveAccessLog` |
| Listings | `Property`, `PropertyClaim`, `PropertyReport`, `PropertyViewEvent`, `ListingWarning`, `Review`, `ReviewReport`, `NearbyPlaceCache`, `UploadedFile`, `EvidenceLink` |
| Renter activity | `SavedProperty`, `SavedSearch`, `RenterPreference`, `Inquiry`, `InquiryMessage`, viewing requests |
| Tenancy | `TenancyAgreement`, `TenancyInvitation`, `TenancyDocument`, `TenancyCase`, `TenancyEvidenceLink`, `TenancyRecordLink`, `ConditionReport`, `MaintenanceRequest`, `CommunicationReport`, `ContractRiskAnalysis`, `DocumentDeletionRequest` |
| Legal and AI | `LegalSource`, `LegalLinkSuggestion`, `CopilotConversation`, `AIUsageEvent`, `AIEvaluationRun` |
| Notifications | `Notification`, `NotificationDelivery`, `EmailTemplate` |
| Platform | `PlatformSetting`, `AdminAuditLog`, `SystemError`, `SystemJobRun` |

Things worth knowing:

- **Tamper evidence.** Agreement changes go into a hash-chained audit trail,
  and admin actions into a hash-chained admin log.
  `GET /tenancy/agreements/:id/integrity` and `GET /admin/audit-logs/integrity`
  verify them.
  Record an agreement change with `appendAuditEvent(agreement, ...)` and then
  `agreement.save()`: the event is stored by the same write as the change, in
  `pendingAuditEvents`. The model's post-save hook then moves it onto the chain
  in an atomic, head-checked update (`drainAgreementEvents`), so two requests
  saving at once can't chain onto the same event. If that step fails, the event
  stays pending until the agreement's next change or the
  `notification_reminders` job. Don't add views or
  downloads to the trail; log them with `recordSensitiveAccess`.
- **Deleting files.** `isFileReferenced` (`services/retentionPurge.service.js`)
  is the one check both the retention purge and approved deletion requests use.
  A new field that stores an `UploadedFile` ID must be added there, or files it
  points at can be deleted.
- **Encrypted fields.** Identity numbers and dates of birth are encrypted
  with `FIELD_ENCRYPTION_KEY` (`services/fieldEncryption.service.js`). Viewing
  them is logged in `SensitiveAccessLog`.
- **History kept from the removed reviewer role.** `TenancyCase.reviewEntries`,
  `sharedWith` fields, `ContractRiskAnalysis` reviewer notes and clause-rewrite
  `reviewerAssessments` remain readable; nothing writes them any more.

## AI calls

Every AI feature calls Claude through `services/aiClient.service.js`, which
sends the request with `services/anthropicClient.service.js` (plain `fetch`).

- **Models.** `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), with optional
  overrides `AGREEMENT_EXTRACTION_MODEL` and `RECOMMENDATION_MODEL`. Without
  `ANTHROPIC_API_KEY`, AI features answer "not configured" and the rest works.
- **Masked input.** Personal identifiers are removed first
  (`piiMasking.service.js`); uploaded files are turned into text on the server
  (`documentText.service.js`, OCR for scans in English and Bangla) and masked.
- **Strict output.** Each answer must match a Zod schema sent as a strict JSON
  schema (structured outputs). Cut-off, refused or off-schema answers are thrown away.
- **Short labels.** Prompts call records `C1`, `S1`, `P1`… instead of database
  IDs, and answers are mapped back before any check.
- **Grounding checks.** Only clauses, sections and records that were actually
  given to the model are kept; extracted clauses are matched to the document text.
- **Clear failures.** `429` and `529` from Claude become "busy, try again"
  (`503`); other failures become friendly messages, with the real reason in the log.
- **Usage.** Every call is saved as an `AIUsageEvent` (feature, model, tokens,
  time, cost) for Admin → AI usage.

| Feature | Service |
|---|---|
| Clause and obligation extraction | `agreementExtraction.service.js` |
| Contract risk check | `contractRisk.service.js` |
| Clause rewrite suggestions | `clauseRewrite.service.js` |
| Legal source suggestions for clauses | `legalSuggestion.service.js` |
| Legal Copilot | `legalCopilot.service.js` |
| Evidence link suggestions | `evidenceLinkSuggestion.service.js` |
| Recommendation ranking | `aiRanking.service.js` |
| Evaluation runs | `aiEvaluation.service.js`, `web/eval/` |

## Notifications

- `notification.service.js` creates in-app notifications and queues email.
- `notificationEvents.service.js` has one function per event (for example
  `notifyLegalSourceSubmitted`, `notifyCopilotAnswerReported`). Legal-source,
  Copilot-report and evaluation events go to admins.
- `notificationTypes.js` lists every type and its default link.
- `notificationDelivery.service.js` sends email (`EMAIL_PROVIDER`: Resend or
  SendGrid over HTTP, or `smtp` such as Gmail through nodemailer) with retries; templates can be edited in
  Admin → Platform settings.

## Background jobs

`services/systemJobs.service.js` runs these. On a normal server,
`instrumentation.js` starts them on timers; a database lock ensures one
instance runs each job. On Vercel, Cron calls `GET /api/v1/cron/all` daily
with `CRON_SECRET`. Admins can run any job from Admin → System, and every run
is recorded in `SystemJobRun`.

| Job | Enabled by |
|---|---|
| Retention purge (abandoned uploads, expired verification documents, deleted accounts' files) | `RETENTION_PURGE_ENABLED=true` |
| Database backup to R2 | `BACKUP_ENABLED=true` |
| Notification reminders (every 15 minutes) | `NOTIFICATION_REMINDERS_ENABLED` (on by default) |
| Daily email digest | Email configured |
| Email delivery worker | Email configured |

## Configuration

Settings are read and validated in `server/config/env.js`; the app refuses to
start the API with a clear list of bad fields. Main settings in `web/.env`:

| Group | Settings |
|---|---|
| Core | `NODE_ENV`, `CLIENT_URL`, `MONGODB_URI`, `TRUST_PROXY_HOPS`, `API_RATE_LIMIT` |
| Firebase | `FIREBASE_SERVICE_ACCOUNT_PATH` or `FIREBASE_SERVICE_ACCOUNT_JSON`, plus the `NEXT_PUBLIC_FIREBASE_*` browser values |
| Admin sessions | `ADMIN_JWT_SECRET` (32+ characters), `ADMIN_JWT_EXPIRES_IN`, `ADMIN_COOKIE_SAMESITE` |
| Files (R2) | `R2_*`, `UPLOAD_URL_TTL_SECONDS`, `MAX_*_SIZE_MB` |
| AI | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `AGREEMENT_EXTRACTION_MODEL`, `RECOMMENDATION_MODEL` |
| Email | `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `API_PUBLIC_URL`, `NOTIFICATION_LINK_SECRET`, `NOTIFICATION_TIME_ZONE`, `NOTIFICATION_DIGEST_HOUR` |
| Privacy | `FIELD_ENCRYPTION_KEY` (+ version and old keys), retention days |
| Jobs | `RETENTION_PURGE_*`, `BACKUP_*`, `NOTIFICATION_REMINDERS_ENABLED`, `CRON_SECRET` |
| Maps | `OVERPASS_API_URL`, `OVERPASS_TIMEOUT_SECONDS`, `ROUTING_WALKING_URL`, `ROUTING_DRIVING_URL` |

`GET /api/v1/health/status` reports what is misconfigured without showing secrets.

## Scripts

Run from `web/`.

| Command | What it does |
|---|---|
| `npm run create-admin -- --email … --name …` | Create an admin or reset their password (`--promote` turns a user into an admin) |
| `npm run import-legal-sources -- --as admin@… [--submit] legal-corpus/*.json` | Import legal sources as drafts (or in review); another admin approves them |
| `npm run remove-legal-reviewers [-- --confirm]` | One-off migration: turns old legal reviewer accounts into renters and clears their leftover access |
| `npm run seed-listings`, `npm run seed-demo-data`, `npm run seed-demo` | Demo listings, demo activity, and the `[DEMO]` dispute scenario |
| `npm run backup`, `npm run restore-backup` | Back up to R2, list or restore backups |
| `npm run eval` | AI evaluation (`--live` calls Claude, `--save` stores the run for the admin page) |

## Adding an endpoint

1. **Controller** in `server/controllers/<area>.controller.js`: load the
   record and check the caller may access it; answer `404` if not.
2. **Service** in `server/services/`: put the logic in plain functions that a
   unit test can call without a database.
3. **Route**: add it to the area's route file with `authenticateUser`,
   `allowRoles(...)` and `validateRequest(schema)` for input. Put specific
   paths before `/:id`.
4. **Tests** in `web/test/`, then `npm test`. Update the endpoint total in
   `test/routes.test.js`.

For a new area, copy a small route file into
`app/api/v1/<new-area>/[[...path]]/route.js` and change its prefix.

## Testing

```bash
cd web
npm test               # unit tests (node:test); no database or network needed
npm run lint
npm run build
npm run eval -- --check
```

Unit tests mock the database and storage. Useful ones: `routes.test.js`
(every route under its prefix, no duplicates, total count),
`auditTargets.test.js` (admin audit target types), and the access tests for
agreements, cases and legal sources.
