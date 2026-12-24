# Step 11 implementation report

**STEP 11 IMPLEMENTED AND PRODUCTION-VERIFIED — launch limitations remain**

Final outcome (2026-12-21): the Step 10 same-session browser revocation gate
passed, both approved Step 11 migrations were applied to project
`ngfnzvtzlwimpspfsjzi`, and the controlled production Storage API suite
passed. Exact-path cleanup and a separate read-only zero-remnant check passed.
The frontend was local and connected to production Supabase; it has not been
deployed publicly. See [STEP_10_REPORT.md](STEP_10_REPORT.md). Historical
pending states below are superseded by the final results section.

## Implemented locally

- A single private `campus-images` bucket, WebP-only and 8 MiB maximum, with
  server-mediated durable writes. Original JPEG/PNG/WebP inputs have purpose limits of 2/5/8
  MiB and are decoded, oriented, resized and stripped of metadata with Sharp.
- Collision-resistant UUID paths scoped to shop/item/user. Existing `shop_media`
  gains optional same-shop `catalog_item_id` and path/object validation. Profiles
  gain `avatar_storage_path`; protected `avatar_url` client writes are revoked
  in the draft. No duplicate media table or signed URLs in database columns.
- `storage.objects` SELECT policy supports only authorized private-bucket
  downloads/signing. Public shop images require eligible metadata and a
  published+verified shop; draft and inactive catalogue content stays hidden.
  Avatar reads are owner-only. Direct normal-client INSERT/UPDATE/DELETE are
  denied, so callers cannot bypass the controlled validation pipeline.
- `POST /api/media/shop` handles cover/gallery/menu/item uploads. The
  ID-scoped `PUT/DELETE /api/media/shop/[mediaId]` routes replace or remove
  images without accepting caller-supplied object paths. Avatar POST/DELETE
  handles own replacement/removal. All require same-origin, bounded input and
  real active Auth context. Identity/assignment is checked again after upload
  before metadata finalization. Shop metadata writes use the caller's RLS
  session; avatar writes are owner-ID and active-status scoped. On failure,
  only the exact new object is eligible for cleanup. Old objects are removed
  only after successful metadata compare-and-swap.
- A narrow `set_shop_cover_image` RPC serializes cover changes per shop and
  preserves the existing unique cover index. A 60-second URL helper signs
  using the ordinary request session, not the service role. An unmounted
  `ImageUploader` offers drag/drop, selection, preview, alt text, retry,
  cancellation, replacement and confirmed deletion. Private signed URLs are
  excluded from Next image optimization. A local-only exact-path orphan scanner
  and recovery command refuses to delete referenced or malformed paths.

## Actual execution and test results

`20261220000500_private_image_foundation.sql` and
`20261220000510_cover_selection.sql` were applied locally with `supabase migration up`
and then to production after a dry run listing exactly those two files.
Remote migration history independently lists both as applied. The first local migration attempt
exposed an ambiguous policy column reference; it was corrected before the
successful local application. Earlier applied Step 7–10 migration files were
not edited.

Files created: the two Step 11 migrations; `src/features/media/lib/{image,paths,storage-server,authorized-url}.ts`;
`src/features/media/components/image-uploader.tsx`; the shop, ID-scoped shop,
and avatar API routes under `src/app/api/media/`; local Storage, image,
route-lifecycle, fault-injection and orphan-recovery tests under `tests/`;
`scripts/reconcile-image-orphans-local.cjs`; and
the narrowly guarded `src/app/shopkeeper/shops/[shopId]/media/page.tsx`;
`docs/{STORAGE_ARCHITECTURE,STEP_11_REPORT}.md`; controlled production test
scripts `tests/step11-storage-bootstrap.cjs`,
`tests/step11-production-storage.cjs`,
`tests/step11-production-fixtures.cjs` and
`tests/step11-production-verify-cleanup.cjs`. Files modified:
`package.json`/`package-lock.json` (Sharp), `next.config.ts` (remove broad
remote image allowlist), generated local `src/types/database.generated.ts`,
and the architecture/schema/security/setup documentation. No `.env.local`
value was changed or exposed.

`tests/storage-api-local.cjs` passed with genuine local Auth sessions and the
local Storage API: public image signing, draft-image denial, assigned preview,
cross-shop denial, own-avatar access and cross-user denial, direct write and
overwrite denial, unauthorized move/deletion ineffectiveness, bucket MIME/size
rejection, nonexistent-object metadata denial, cover replacement/removal and
cross-shop cover denial, assignment revocation and suspension. The service-role
key was used only for fixture setup/cleanup and the intentionally controlled
upload side of the model; permission assertions used public-key sessions.
`tests/media-image-validation.cjs` passed real PNG decode/resize/WebP output,
MIME/extension mismatch, unsupported SVG, oversized input and path traversal
checks. Independent read-only local SQL confirmed **0** remaining Step 11 test
Auth users, shops and image objects after cleanup. Production fixtures were
subsequently created and independently cleaned as described below.

`tests/media-route-local.cjs` passed real-session local Next route upload,
cross-shop deletion denial, shop image replacement/deletion and avatar
replacement/deletion. `tests/media-failure-recovery-local.cjs` injected a
temporary local trigger to fail metadata insertion *after* object upload;
the route returned a failure and removed the exact new object. The trigger and
all fixtures were removed. `tests/media-orphan-recovery-local.cjs` confirmed
dry-run preservation and exact unreferenced-object removal. A final independent
local SQL check found **0** route/failure-test users, shops, image objects and
fault triggers.

The route test was extended after adding the narrow shop-specific media page.
Genuine local Auth-cookie requests passed assigned-shop access, cross-shop
denial and same-session revocation. Next streamed denied navigation as a
`NEXT_REDIRECT`/refresh to `/access-denied` without protected page content;
this was verified explicitly. It is not a production browser test.

`tests/media-concurrency-local.cjs` passed simultaneous cover selection, two
image replacements, deletion racing replacement, concurrent avatar replacements
and assignment revocation during a deliberately delayed local upload. It
confirmed exactly one cover, no broken metadata references, no permanent
replacement/avatar orphans and denial after revocation. Independent local SQL
found **0** remaining concurrency users, shops, objects and delay triggers.

TypeScript type checking passed after the local schema contract was regenerated
into `src/types/database.generated.ts`. ESLint passed with no warnings/errors
(a local `blob:` preview intentionally uses an unoptimized `<img>`). The final
production build passed and includes all three protected media route paths.
End-to-end route tests above targeted only the local stack, not production
Storage.

After the conditional deployment approval, Sharp was updated to 0.35.6 and
Zod to 4.6.7. Image validation, 19 Auth/authorization unit tests, TypeScript,
ESLint, the production build and the affected local HTTP lifecycle test passed
again. Input MIME, extension and magic bytes are now checked before handing
bytes to Sharp, narrowing the decoder attack surface. No framework-major
upgrade was made.

## Pending / limitations

- Production migration, bucket and controlled fixture verification passed;
  exact-ID cleanup was independently confirmed. The user accepted the
  documented PostCSS exposure-reduction measures as a **temporary,
  conditional risk**, not a vulnerability fix. The advisory remains open and
  must be reassessed before public launch.
- No full dashboard/gallery or avatar display is mounted; the reusable uploader
  is ready for future protected pages. Browser preview/mobile interaction,
  cancellation during a live upload is not tested. Concurrent replacement was
  tested via genuine local HTTP sessions, not a visual browser interaction.
  There is no progress-percent transport. The current route test uses genuine
  Auth cookies and HTTP requests, not a visual browser interaction.
- The orphan recovery tool is local-only and requires an exact path for
  deletion. Production needs a separately authorized cleanup job or operator
  runbook. Automatic retry/quarantine, aggregate storage/gallery quotas and
  duplicate-content prevention are not implemented.
- Protected signed URLs remain valid for up to 60 seconds after a permission
  change. Private image responses must be `no-store`; no shared optimizer cache
  is used. The project's actual plan, global Storage limits and bandwidth
  monitoring have not been audited, so no cost claim is made.
- The dependency audit below retains one high-severity transitive PostCSS
  package entry through Next 15. The user temporarily accepted the documented
  mitigation for controlled verification; the finding remains open for launch.
- Existing homepage, directory, sample details, Auth and route guards were not
  changed or connected to live media. The user manually confirmed phone-width
  readability without overflow on the local homepage, directory and sample
  detail, plus readable dark-mode text, cards, buttons, inputs, icons and
  navigation and working theme switching on `/design-system`. These are local
  visual passes for those pages only. Visual testing of the new upload UI,
  protected shop-specific route and a publicly deployed frontend remain pending;
  in-app and desktop browser-control connections were unavailable.

## Dependency audit and public-launch hold

The initial npm audit reported four affected package entries:

| Package | Initial version / severity / scope | Use and remediation | Current result |
| --- | --- | --- | --- |
| `sharp` | 0.34.5; high; direct production | Decodes untrusted images, so applicable. Updated to 0.35.6; its 0.x minor change passed real image validation and TypeScript. [Advisory](https://github.com/advisories/GHSA-f88m-g3jw-g9cj). | Resolved. |
| `zod` | 3.25.76; high; direct production | Validates Auth forms/env and trusted authorization RPC results. The advisory concerns oversized collections; untrusted form schemas have no array input, but the package was affected. Updated to 4.6.7; TypeScript and 19 Auth/authorization tests passed. Major-library semantics still warrant browser regression. [Advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). | Resolved. |
| `postcss` under `next` | 8.4.31; high; transitive of direct production `next` | Next processes checked-in CSS during builds; no user CSS processing or embedding pipeline was found in `src`. Next 15.5.31 pins 8.4.31. A same-major override left npm's tree invalid and was removed. The newest Next 15 security release still pins it; audit proposes Next 16.5.3, a major framework upgrade not authorized. Four advisories apply to this single copy: [XSS](https://github.com/advisories/GHSA-qx2v-qp2m-jg93), [source-map file read](https://github.com/advisories/GHSA-6g55-p6wh-862q), [incomplete source-map fix](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp), [path-traversal source-map read](https://github.com/advisories/GHSA-r28c-9q8g-f849). | **Unresolved; public-launch hold.** |
| `next` | 15.5.31; moderate audit meta-entry; direct production | Reported via the vulnerable nested PostCSS, not a separate verified app defect. Suggested Next 16.5.3 is a major upgrade requiring approval/full regression. | Unresolved with PostCSS. |

The top-level Tailwind PostCSS copy is 8.5.35 and is not the affected nested
copy. Latest audit: **2** entries (one moderate, one high). No blind audit fix
or major Next upgrade was performed. PostCSS appears build-path-only here, but
the high advisory is reported before deployment rather than silently accepted.
The documented exposure reduction is to build only reviewed repository CSS
with trusted plugins in a restricted CI environment; never feed user-submitted
CSS or source maps to Next/PostCSS, and never concatenate processed CSS into
an HTML `<style>` element. User-uploaded media remains decoded as image data,
not CSS. This reduces the apparent exploitability for this app but does not
patch the vulnerable dependency or clear `npm audit`. PostCSS 8.5.23 or later
fixes all four reported PostCSS advisories, but there is no verified compatible
Next 15 release using it. Revisit an upstream Next 15 patch, a separately
tested override, or an approved Next 16 migration; do not treat the mitigation
alone as authorization to deploy.
The user explicitly accepted this temporary risk for continued production
verification. Keep Next 15.5.31, reviewed repository CSS and trusted plugins;
do not add user CSS, untrusted source maps, dynamic stylesheet compilation or
untrusted CSS plugins. Do not suppress the audit finding. Reassess before
public launch and patch when a verified compatible release is available.
This acceptance does not waive the remaining browser/security checks.

## Historical production gate and user action (superseded)

The separate Step 11 deployment and fixture plan below is conditionally
approved, but its browser prerequisite is not yet met. Migration history
confirmed the target as `ngfnzvtzlwimpspfsjzi` (production), with Steps 7–10
applied and only `20261220000500` and `20261220000510` pending. A read-only
`supabase db push --dry-run` listed exactly those two files and no seeds/roles;
**no migration was applied**. Complete genuine Step 10 production browser
checks (manual one action at a time because browser control is unavailable)
before pushing. The temporary PostCSS risk acceptance is recorded above; it
does not make the advisory resolved. Do not begin Step 12.

### Partial production browser verification and cleanup

An exact-target fixture used one dedicated temporary Auth user, two
draft/unverified shops and one assignment; no image object or media record was
created. A private terminal prompt supplied the fixture password without
printing or storing it. The user reported **PASS** for assigned-shop media
route access, cross-shop media route denial, shopkeeper denial at `/admin`,
and phone-width/dark-mode readability of the protected uploader. Assignment A
was then revoked while the browser session remained open, but the local
frontend stopped and the subsequent browser result was not obtained. Thus
the same-session browser revocation check is **pending**, not a pass.

Exact-ID cleanup revoked the assignment and test role before removing the
assignment, both shops and the Auth user. A separate read-only check returned
zero remaining fixture Auth users, profiles, shops, assignments, media rows and
storage objects. The user's pre-existing account was inspected read-only and
left untouched. The production-linked local frontend was stopped after this
attempt. Because the Step 10 gate is incomplete, **neither approved Step 11
migration was applied**, and no production Storage test was run.

## Historical proposed production deployment (superseded)

1. Review and dry-run only
   `20261220000500_private_image_foundation.sql` and
   `20261220000510_cover_selection.sql`, confirming no other pending change.
   Confirm the actual project plan/global file limit and backup readiness.
2. The migrations create one **private** `campus-images` bucket, maximum 8 MiB,
   accepting only `image/webp` objects after server normalization from
   JPEG/PNG/WebP. There is one operation-aware `storage.objects` SELECT policy
   for authorized sign/download; ordinary INSERT/UPDATE/DELETE/list remain
   denied. `shop_media` receives a same-shop item FK, constrained paths and
   object-existence trigger; profiles receive `avatar_storage_path`; avatar_url
   client writes are revoked. Cover changes use a narrow shop-locked RPC.
   Existing 14-table Step 10 RLS policies are otherwise left intact.
3. Deploy the server-only upload/replacement/deletion routes with the migration.
   They use the service-role key only for generated/scoped object operations
   and owner-scoped avatar metadata. No request can submit an arbitrary bucket,
   target user or object path. Production currently has **0** `shop_media`
   rows, **0** non-null legacy avatar URLs and **0** matching buckets, so the
   new constraints have no existing media/avatars to rewrite. No existing
   legitimate shop or user would be modified by the proposed tests.
4. A *separate approval* would authorize four temporary Auth users (student,
   shopkeeper A, shopkeeper B, administrator), two synthetic shops (A kept
   draft/unverified; B temporarily published/verified **only if explicitly
   approved**), and active A→A/B→B assignments. Proposed exact object set:
   A gallery, A menu, A catalogue-item photo, B cover, B gallery, and the
   student's avatar—six normalized WebP files, each at most 100 KiB, total at
   most 600 KiB plus metadata. Real object UUIDs, account/shop/item IDs and
   paths would be recorded before each write in a resumable ignored manifest.
   Public/draft signing, cross-shop/user denial, upload/replacement/deletion,
   revocation and suspension would be tested with genuine public-key sessions.
5. Cleanup would revoke temporary privileged assignments/roles first, remove
   exact metadata and six recorded object paths, delete dependent test rows,
   shops and Auth users, and independently verify zero fixture remnants and
   retained-session denial. On partial failure, stop writes and resume cleanup
   from the manifest; never sweep or delete unrelated production objects.
6. If a deployment defect occurs, prefer a reviewed forward-fix migration.
   Do not reset production or drop a bucket that may contain objects. Revoke
   newly exposed permissions only if necessary under a separate reviewed
   emergency change; signed URLs already issued may last 60 seconds.

## Final production verification (2026-12-21; supersedes pending notes above)

- The Step 10 production browser gate passed: a genuine shopkeeper session
  opened assigned shop A, then its exact assignment was revoked. Refreshing
  in the **same signed-in tab** showed `Access denied` with no uploader. The
  prior browser checks also passed cross-shop and `/admin` denial, narrow-screen
  readability and dark-mode readability. The browser fixture (marker
  `470a5a35fed5`) was exact-ID cleaned and independently verified: 0 users,
  shops, assignments, media rows and objects remain.
- A production `supabase db push --dry-run --remote` listed only
  `20261220000500_private_image_foundation.sql` and
  `20261220000510_cover_selection.sql`. The user applied exactly those two
  migrations; a separate remote migration-list query confirmed both versions
  applied. No earlier migration or Step 10 policy was edited.
- A read-only production Storage API check confirmed `campus-images` exists,
  is private, limits objects to 8,388,608 bytes, and permits only `image/webp`.
  The applied migration defines one operation-aware `storage.objects` SELECT
  policy for authorized sign/download and no ordinary client write policy.
  Behavioral tests below confirmed the key policy boundaries; a separate
  direct `pg_policy` catalog inventory was not run.
- The first production test invocation stopped at a local frontend 404 before
  creating image fixtures. Its exact cleanup and independent check passed:
  0 temporary users, shops, assignments, media rows and objects. The local
  server conflict was resolved before the final run.
- The final controlled batch (marker `16ea639359fb`) used **4** temporary
  Auth users (student, shopkeepers A/B and administrator), **2** shops kept
  draft/unverified throughout, **2** assignments and **6** recorded WebP
  object paths. Permission assertions used real public-key Auth sessions;
  the service-role credential was used only for authorized setup, inspection,
  scoped durable writes and cleanup. Production tests passed authorized shop
  upload, invalid replacement retention, successful replacement and deletion,
  cover switching, cross-shop upload/replacement/deletion/association denial,
  nonexistent-object association denial, anonymous/student draft signing
  denial, assigned-shop signing, direct-client write denial, owner-only avatar
  signing, avatar upload/replacement/deletion, suspended-account denial and
  same-session revoked-assignment denial for upload and signing. Normalized
  objects decoded as WebP with no EXIF/XMP/IPTC; recorded total was 400 bytes,
  well below the 600 KiB fixture cap. Both shops stayed unpublished.
- The suite's `finally` cleanup revoked privileged access before deleting
  exact fixture media/objects, assignments, shops and Auth users. It reported
  no cleanup failures. A **separate read-only** exact-ID verification returned
  **0** remaining temporary Auth users, profiles, shops, assignments, media
  rows or Storage objects. The ignored manifest retains IDs and check results
  without passwords or access tokens. Existing legitimate users/shops were not
  modified. No test account remains privileged.
- Earlier local migration, Storage API, image-validation, HTTP lifecycle,
  fault-injection, concurrency and orphan-recovery tests passed as recorded
  above. TypeScript, ESLint and production build passed after the last
  application-code changes; this final production pass changed only test
  harness/report files, whose JavaScript syntax checks passed. Those local
  tests were not rerun unnecessarily.

Limitations: the private signed-URL creation boundary was tested, but expiry
was not verified by waiting 60 seconds; already issued URLs may remain usable
until expiry after revocation. A published-image public read was tested locally,
not in production, because the approved production shops had to remain draft.
The new uploader's responsive/dark appearance was manually checked, but a
visual browser upload/replacement/deletion interaction and live cancellation
were not tested. There is no deployed public frontend, full mounted gallery or
automated production orphan job. The actual Supabase plan/global storage quota
and backup readiness were not independently audited. The nested Next/PostCSS
advisory remains **unresolved** under temporary, conditional risk acceptance:
only reviewed repository CSS and trusted plugins may be processed; no
user-supplied CSS, untrusted source maps or dynamic stylesheet compilation.
Reassess and apply a verified compatible patch before public launch. No Next
major upgrade was made, and no audit finding was suppressed. Do not begin
Step 12 without explicit approval.
