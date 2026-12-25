# NEVE frontend

How the pages of NEVE are built: routing, sign-in, layouts, components and
how pages talk to the API. For the API itself see [BACKEND.md](BACKEND.md);
for a click-through of every feature see [TESTING.md](TESTING.md).

NEVE is **one Next.js 16 app** in `web/`. The same app serves the pages and
the API (`/api/v1`), so the frontend calls the API on the same origin, with
no CORS. All paths below are inside `web/src/`.

## Stack

| Part | Used for |
|---|---|
| Next.js 16 (App Router, Turbopack in dev) and React 19 | Pages, routing, layouts |
| Tailwind CSS 4 | Styling, with the theme in `index.css` |
| Firebase Auth (client SDK) | Sign-in for renters and landlords |
| Leaflet and react-leaflet | Maps (search map, pin picker, neighbourhood) |
| MapLibre GL and `@maplibre/maplibre-gl-leaflet` | Draws the OpenFreeMap base map under Leaflet, with place names in English |
| `next/font` (Inter, Plus Jakarta Sans) | Fonts |

## Folder layout

```
src/
├── app/                  Next.js routes (pages and the API)
│   ├── layout.jsx        Root layout: fonts, AuthProvider, reveal script
│   ├── (public)/         Pages anyone can open, with PublicLayout
│   ├── (auth)/           Sign-in, sign-up, complete profile, admin sign-in/setup
│   ├── (workspace)/      Signed-in pages, with RequireAuth + WorkspaceLayout
│   └── api/              The API (see BACKEND.md)
├── views/                The page components (the real UI), by area
├── components/           Shared building blocks (layouts, UI kit, maps, cards)
├── context/AuthContext.jsx   Who is signed in, their profile and role
├── hooks/                useApi (data loading), useSaved (favourites)
├── lib/                  API client, Firebase, admin session, roles, formatting
├── nav.js                Menus for the public header and each role's sidebar
└── index.css             Tailwind import and theme tokens
```

**Rule of thumb:** files in `app/` stay thin. A page file only sets the title
(`metadata`), wraps the view in `RequireAuth` with the allowed roles, and
renders a component from `views/`. The UI lives in `views/`.

```jsx
// app/(workspace)/copilot/page.jsx
export const metadata = { title: "Legal Copilot" };

export default function Page() {
    return (
        <RequireAuth roles={ROLES.TENANCY}>
            <Suspense fallback={<Loading />}>
                <LegalCopilot />
            </Suspense>
        </RequireAuth>
    );
}
```

## Route groups and pages

Folders in brackets, such as `(public)`, group pages without adding to the URL.

### `(public)`: anyone, wrapped in `PublicLayout` (header, footer, announcement)

| URL | View | What it shows |
|---|---|---|
| `/` | `public/Landing` | ContractMind home page with the clause checker (`#try`) and the four steps (`#how-it-works`) |
| `/properties` | `public/PropertyDiscovery` | Search, filters, map search |
| `/properties/[id]` | `public/property/PropertyDetails` | Listing details, inquiry, viewing request, reviews |
| `/properties/[id]/true-cost` | `public/property/TrueCost` | Monthly, move-in and lease costs |
| `/properties/[id]/neighborhood` | `public/property/NeighborhoodIntel` | Nearby places and travel times |
| `/compare` | `public/PropertyComparison` | Side-by-side comparison (from `CompareBar`) |
| `/users/[id]` | `public/PublicProfile` | Public profile, badges, landlord stats |
| `/privacy` | `public/PrivacyPolicy` | Published privacy policy |

### `(auth)`: sign-in pages

| URL | View |
|---|---|
| `/sign-in`, `/sign-up` | `auth/SignIn`, `auth/SignUp` (Firebase: email or Google) |
| `/complete-profile` | `auth/CompleteProfile`: choose renter or landlord after first sign-in |
| `/admin/sign-in` | `auth/AdminSignIn`: email and password, admin portal |
| `/admin/setup` | `auth/AdminSetup`: a new admin chooses a password from a setup link |

### `(workspace)`: signed in; `layout.jsx` wraps every page in `RequireAuth` and `WorkspaceLayout`

| Who | URLs |
|---|---|
| Renter and landlord (`ROLES.TENANCY`) | `/agreements`, `/agreements/[agreementId]` and its `/clauses`, `/risks`, `/documents`, `/evidence`, `/condition` (and `/condition/compare`), `/maintenance`, `/cases`; `/cases/[caseId]`; `/compliance`, `/risk-sentinel`, `/copilot`, `/invitations`, `/invitations/[invitationId]` |
| Renter | `/renter` (dashboard), `/saved`, `/saved-searches`, `/recommendations`, `/viewings` |
| Landlord | `/dashboard`, `/listings`, `/listings/new`, `/listings/[id]/edit`, `/listings/[id]/media`, `/listings/[id]/claims`, `/listings/viewings`, `/listings/warnings` |
| Renter and landlord | `/inquiries` (shared view), `/verification` (`ROLES.VERIFICATION`) |
| Everyone signed in | `/notifications`, `/settings` |
| Admin | `/admin` (platform health) and `/admin/governance` (GovernanceIQ), `/admin/users`, `/appeals`, `/verifications`, `/moderation`, `/legal-sources`, `/audit-logs`, `/security`, `/data-retention`, `/system`, `/system-errors`, `/settings`, `/ai-oversight`, `/ai-evaluations` (and `/ai-evaluations/[runId]`), `/ai-usage` |

### The five challenges in the pages

| Challenge | Page | View |
|---|---|---|
| ContractMind | `/agreements/[agreementId]/clauses` and `/risks` | `tenancy/ClausesAnnotations`, `tenancy/ContractRisks` |
| ComplianceOS | `/compliance`, and the agreement's **Legal checks** tab (`/agreements/[agreementId]?tab=legal`) | `tenancy/ComplianceOverview`, `tenancy/LegalChecks` |
| Legal Copilot | `/copilot`, and the floating panel | `legal/LegalCopilot`, `components/CopilotLauncher` |
| GovernanceIQ | `/admin/governance` | `admin/GovernanceIQ` |
| Risk Sentinel | `/risk-sentinel` | `tenancy/RiskSentinel` |

They link to each other with URL parameters, so a finding always leads to its
source:

| Link | Opens |
|---|---|
| `/agreements/[agreementId]?tab=legal` | The agreement on its **Legal checks** tab (from Risk Sentinel and ContractMind). `AgreementDetails` reads `?tab=` once, on first render. |
| `/agreements/[agreementId]/clauses#clause-<clauseId>` | The clauses page scrolled to that clause, to suggest fairer wording (from a ContractMind finding) |
| `/copilot?agreementId=<id>&q=<question>` | Legal Copilot on that agreement with the question filled in but not sent, so nothing calls the AI until the person asks (from **Legal checks**; `copilotLink` in `LegalChecks.jsx`) |

With an agreement attached, Legal Copilot's starter questions begin with
questions about the agreement (`startersFor` in `LegalCopilot.jsx`). An answer
given from the legal rule checks without AI is badged "From Neve's legal rule
checks (AI unavailable)".

## Roles on the frontend

There are three roles: `renter`, `landlord` and `admin`. `lib/roles.js` holds the
lists that pages pass to `RequireAuth`:

```js
export const ROLES = {
    RENTER: ["renter"],
    LANDLORD: ["landlord"],
    INQUIRY: ["renter", "landlord"],
    TENANCY: ["renter", "landlord"],
    ADMIN: ["admin"],
    VERIFICATION: ["renter", "landlord"],
    ANY: ["renter", "landlord", "admin"],
};
```

`nav.js` builds each role's sidebar (`workspaceNav(role)`) and the public
header (`PUBLIC_NAV`). `homePathForRole(role)` in `AuthContext.jsx` decides
where each role lands after sign-in: `/renter`, `/dashboard` or `/admin`.

In `WorkspaceLayout`, the sidebar's groups slide open and closed, one at a time.
The group of the current page opens by itself (`navGroupOf`): the closest matching
link wins, so a contract's own pages keep **ContractMind** open.

**Frontend checks only shape what people see.** The API checks every
request again; never rely on a page guard for security.

## Signing in

There are two kinds of session:

| Who | How | What the browser holds |
|---|---|---|
| Renter, landlord | Firebase Auth (email/password or Google) | A Firebase ID token, sent as `Authorization: Bearer …` |
| Admin | `/admin/sign-in` → `POST /api/v1/auth/admin/login` | An httpOnly cookie, plus a flag in `localStorage` (`lib/adminSession.js`). Requests add the `X-Neve-Admin: 1` header. |

`AuthProvider` (`context/AuthContext.jsx`) tracks the session and loads the
Neve profile from `GET /api/v1/auth/me`. `useAuth()` returns:

- `status`: `loading`, `signed_out`, `needs_profile` (signed in but no Neve profile yet), `ready` or `error`;
- `profile` and `role`;
- `reloadProfile()` and `signOut()` (which also ends an admin session).

`RequireAuth` (`components/RequireAuth.jsx`) uses that status:

1. `loading`: shows "Checking your account…".
2. `signed_out`: redirects to `/sign-in?next=…` (or `/admin/sign-in` for `/admin` pages).
3. `needs_profile`: redirects to `/complete-profile`.
4. Suspended account: shows the appeal screen (`views/account/Appeals`).
5. Wrong role: shows "Access denied".
6. Otherwise: renders the page.

When the API reports a revoked session, `lib/api.js` fires
`SESSION_REVOKED_EVENT` and the app signs the user out.

## Calling the API

Always use `lib/api.js`. It adds the right credentials, builds query strings
and turns errors into `ApiError` objects (`status`, `message`, `errors`, `code`).

```js
import { api } from "../../lib/api";

await api.get("/tenancy/agreements", { page: 1, limit: 20 }); // query params
await api.post("/copilot/conversations", { agreementId });      // JSON body
await api.patch(`/tenancy/cases/${id}/status`, { status: "closed" });
await api.del(`/saved-properties/${propertyId}`);
```

- The base URL is `/api/v1`, or `NEXT_PUBLIC_API_BASE_URL` if it is set.
- Friendly messages replace raw ones for `429` (too many requests) and `500`.
- For files, `lib/api.js` also has `uploadFile(file, { purpose, propertyId })`
  (presign → upload straight to R2 → complete), `openPrivateFile(fileId)` for
  signed links, and `downloadAuthenticated(path, filename)` for PDFs and exports.

### Loading data in a component

`hooks/useApi.js` runs a loader and tracks its state. Only the newest request
can update the state, so a slow old response never overwrites a newer one.

```jsx
const risk = useApi(() => api.get(`/tenancy/agreements/${agreementId}/risk-analysis`), [agreementId]);

if (risk.loading && !risk.data) return <Loading text="Loading risk analysis…" />;
if (risk.error) return <ErrorBox error={risk.error} onRetry={risk.reload} />;
const analysis = risk.data?.data;
```

After a change, call `risk.reload()`. Pass `{ enabled: false }` to wait.

## Shared components

### UI kit: `components/ui.jsx`

| Component | Use |
|---|---|
| `Button`, `ButtonLink` | Buttons and button-styled links (`variant`: primary, secondary, outline, ghost, danger, light) |
| `Card` | White panel; adds the scroll-reveal animation |
| `Badge`, `StatusBadge` | Small labels; `StatusBadge` maps record statuses to colours |
| `PageHeader` | Eyebrow, title, description and actions at the top of a page |
| `Loading`, `ErrorBox`, `Empty` | Loading, error (with retry) and empty states |
| `Disclaimer` | Boxed notes such as "Not legal advice" |
| `Field`, `fieldErrors` | Form field with label, hint and server field errors |
| `Tabs`, `Pagination`, `Stat` | Tabs, page controls and number tiles |

### Other components

| Component | Purpose |
|---|---|
| `PublicLayout`, `WorkspaceLayout` | Page frames: header and footer, or the role sidebar |
| `RequireAuth`, `Redirect` | Page guard and client redirect |
| `Announcement` | Site banner set in Admin → Platform settings |
| `CopilotLauncher` | Floating Legal Copilot chat on workspace pages (linked to the agreement when on one) |
| `PropertyCard`, `CompareBar`, `CostBreakdown`, `UtilitiesFeesEditor` | Listing cards, the compare tray and cost tables |
| `MapView`, `LeafletMap`, `PinPicker`, `LeafletPinPicker` | Maps (Leaflet is loaded only in the browser) |
| `EnglishBaseMap` | The base map inside both maps: OpenFreeMap tiles with English labels (`src/lib/mapStyle.js`) |
| `ViewingActions` | Buttons for a viewing request, per role and status |
| `RevealObserver`, `motion.jsx`, `LazySection` | Scroll-reveal and lazy loading |
| `NavLink`, `Logo` | Menu links with active state, and the logo |

### Helpers in `lib/`

| File | What it has |
|---|---|
| `format.js` | `money`, `date`, `dateTime`, `relativeTime`, `label` (snake_case → words), `percent`, `idOf` |
| `firebase.js` | Firebase app and `auth` (null when Firebase isn't configured) |
| `adminSession.js` | Admin session flag, expiry and sign-out events |
| `language.js`, `mapStyle.js` | Detecting Bangla text (also used by the API), and English labels for the base map |
| `dueDate.js`, `viewingTime.js` | Overdue and due-soon dates in Bangladesh time, and viewing countdowns |
| `compare.js`, `geo.js`, `utilityCosts.js` | Compare tray storage, distance helpers, cost estimates |

## Views by area (`views/`)

| Folder | Contents |
|---|---|
| `public/` | Landing, discovery, comparison, privacy, public profile, and `property/` (details, true cost, neighbourhood, travel times, reviews) |
| `auth/` | Sign-in, sign-up, complete profile, admin sign-in and setup |
| `renter/` | Dashboard, favourites, saved searches, preferences, recommendations, AI ranking, viewing requests |
| `landlord/` | Dashboard, my properties, property form, media, claims, listing warnings, viewing management |
| `shared/` | Inquiries (renter and landlord) |
| `tenancy/` | Agreements and every agreement tab: clauses, AI panels, rewrites, risks, legal checks, documents, condition, maintenance, evidence graph, integrity, cases and statements, compliance, Risk Sentinel, invitations |
| `legal/` | Legal Copilot, Legal sources (admin), AI oversight (admin) |
| `account/` | Settings panels, notifications, verification, appeals |
| `admin/` | GovernanceIQ, platform health, users, appeals, verification queue, moderation, audit trail, security, data retention, system jobs and errors, notification deliveries, settings, AI usage, AI evaluations |

## Styling

- Tailwind CSS 4, set up by `@import "tailwindcss"` in `index.css`.
- Theme tokens are in the `@theme` block: colours such as `canvas`, `panel`,
  `mist`, `line`, `forest` (primary), `ink`, `muted`, and tones like
  `amber-ink` and `rose-ink`, plus the font families. Use these names in
  classes (`bg-panel`, `text-muted`, `border-line`) instead of raw colours.
- Common classes: `field` for inputs, `eyebrow` for small headings.
- Scroll reveal: elements with `data-reveal` start hidden and fade in. The
  root layout adds a `reveal-ready` class before first paint (through
  `next/script`), and only when the user hasn't asked for reduced motion.

## Adding a page

1. **Write the view** in `views/<area>/MyPage.jsx` with `"use client"` at the
   top. Load data with `useApi` and `api`, and show `Loading`, `ErrorBox` and
   `Empty` states.
2. **Add the route**: create `app/(workspace)/my-page/page.jsx` (or under
   `(public)`), set `metadata.title`, and wrap the view in
   `RequireAuth roles={ROLES.…}`. Wrap it in `Suspense` if the view reads
   `useSearchParams`.
3. **Add it to the menu** in `nav.js` for the roles that should see it.
4. **Make sure the API checks access.** The page guard is only for display.
5. Run `npm run lint` and `npm run build`, and click through the page.

## Things to watch

- **Hydration errors** ("server rendered text didn't match the client")
  usually mean the browser holds old JavaScript after code changes. Hard-refresh
  (Ctrl+Shift+R); if it stays, stop `npm run dev`, delete `web/.next` and start
  again. Don't run `npm run build` while `npm run dev` is running.
- Don't render raw `<script>` tags in components; use `next/script`.
- `NEXT_PUBLIC_*` settings are built into the page code: rebuild after changing them.
- Leaflet needs `window`, so map components load only in the browser.
- Write all interface text in English. Neve reads English only: documents in
  Bangla and Copilot questions in Bangla are refused with a message.

## Testing the frontend

- `npm run lint`: ESLint with the Next.js rules.
- `npm run build`: catches build and server-rendering errors.
- `npm run test:e2e`: Selenium smoke tests of public pages (start the app
  first). See `web/README.md`, "Browser testing".
- Manual click-through: [TESTING.md](TESTING.md).
