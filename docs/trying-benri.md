# Try BenriCMS locally

The product homepage now has **Try BenriCMS** as its primary action and keeps
**Self-host for free** beside it. New EN/PL starters link to `app.benri.com`;
this is the intended public address, not evidence of a deployed service.
The local website launcher rewrites that address to
`http://app.benri.localhost:8182` when initializing an empty installation.
Existing saved pages are never reseeded. Update their CTA fields in Builder.

## Run the visitor flow

Build a trusted CMS image from the current source, including the
`init-starter-site` operator command, themes and Builder:

```bash
docker build -t benri-cms:local .
docker build -f deploy/demos/Dockerfile -t benri-cms:trial-local .
npm run trial -- --image benri-cms:trial-local
```

Open `http://app.benri.localhost:8182`, or click **Try BenriCMS** on the product
website. The app automatically assigns a prepared workspace and opens its
homepage inside the real Builder. There is no demo creation form, credential
screen, sign-in step or dashboard to navigate. Language follows the browser
(or the saved trial preference). The top bar identifies the demo, explains
that the page will not be saved, and links back to BenriCMS. Save and its keyboard
shortcut do not persist page changes; refreshing discards the current edits.
`CMS_TRIAL_HOME_URL` configures the return destination; the local trial image
uses `http://benri.localhost:8180`.

The service prepares one English and one Polish spare in the background. Each
has its own CMS/PostgreSQL runtime, seeded content and server-held credentials.
Claiming a ready spare is an atomic database operation, without waiting on the
provisioning lock. Missing spares fall back to background preparation with a
brief opening screen; a cold startup or an exhausted pool can still take time.
The worker warms the starter's renderers and authenticated session before it
marks a newly prepared spare ready.

Browser entry uses an authenticated administrator-only ticket endpoint in the
isolated CMS. A ticket expires after 30 seconds, can be used once, and cannot
revive a revoked session or disabled user. The browser receives it in a URL
fragment, clears the fragment before redeeming it, and receives the normal
HttpOnly CMS cookie. Passwords never appear in the trial API or UI. The handoff
routes return HTTP 404 unless `CMS_TRIAL_MODE=true`; only the dedicated
[trial runtime image](../deploy/demos/Dockerfile) opts in. Standard self-hosted
images and login behavior stay unchanged.

Demo sessions do not log visitors out for inactivity. In trial mode, the idle
window matches the full session lifetime, so an idle session remains valid until
its absolute expiry or revocation. Temporary demo workspace expiry still applies.
Regular installations retain their configured inactivity timeout.

Demo admin settings hides user management. The server also rejects account
creation and reissuing invitations, so visitors cannot add real users or send
invitation emails. Regular installations keep user management.

The app binds only to loopback and accepts the configured local Host/Origin.
It is for a trusted local workstation. Do not proxy it onto a public domain.
It has Docker access and is not the production Cloud scheduler. The
[launch plan](benri-launch-plan.md) tracks public deployment requirements.

## Cloud launch updates

The notice invites visitors to play with the demo and clearly labels **BenriCMS
Cloud** as coming soon. It describes saving/publishing your own site as a future
Cloud feature; joining the list does not save the demo or create a Cloud account.

**Get launch updates** opens an accessible signup dialog while keeping the
editor open. Visitors enter an email and explicitly opt in to Cloud launch news.
The control service validates and deduplicates addresses, records the consent
version/time and EN/PL preference, and limits repeated submissions. The dialog
shows success only after the backend stores the signup; errors keep the form
available for retry.

Signups persist in `launch_waitlist` in the same private `trials.sqlite3`
control database. Demo expiry does not remove that list. No subscriber-list
endpoint is exposed and no emails are sent by this implementation. Optional Brevo sync copies contacts only. Operators control email delivery in Brevo.

`CMS_TRIAL_SIGNUP_URL` configures the public signup endpoint; the local trial
image uses `http://app.benri.localhost:8182/api/waitlist`. The endpoint accepts
JSON `{email, language, consent: true}` from the app or a known, unexpired demo
origin. It never needs a CMS session cookie or CSRF token. `CMS_TRIAL_CLOUD_NAME`
defaults to `BenriCMS Cloud` and controls the service label.

## Optional Brevo waitlist sync

Create a normal text contact attribute named `BENRI_LANGUAGE` in Brevo.
Use an API key with access to read contact attributes and create/update contacts.
Set `CMS_TRIAL_BREVO_LIST_ID` to the destination list number and inject
`CMS_TRIAL_BREVO_API_KEY` as a secret into the trial server environment before
starting it. The server does not read .env files. Leave the key unset to disable sync.

On startup and every minute after each pass, the worker sends pending
cloud-launch-v1 signups (including earlier signups) with their en/pl preference.
It retries failures and records successes per list in SQLite. Changing the list ID
copies all eligible signups to the new destination. Keep consent records private.
The worker never explicitly clears a blocklist flag. Check suppressions before
importing and keep welcome automations off during backfill to avoid old welcomes.
Before enabling the welcome automation, check the pending count in the private
control database, replacing `123` with the configured Brevo list ID:

```sql
SELECT COUNT(*) FROM launch_waitlist w
WHERE w.consent_version = 'cloud-launch-v1'
  AND NOT EXISTS (
    SELECT 1 FROM brevo_synced s
    WHERE s.email = w.email AND s.list_id = 123
  );
```

Wait for zero before activating the automation. A non-zero count means signups
are still pending; persistent failures need operator investigation in the private
database and Brevo before activation. Do not copy subscriber addresses into logs
or support reports. This form uses single opt-in: it records a checkbox assertion,
not verified mailbox ownership. The welcome email is not double opt-in confirmation.

Authenticate the sender domain and verify the sender in Brevo. Import the
[English](../app/trial/emails/welcome-en.html) and
[Polish](../app/trial/emails/welcome-pl.html) HTML into separate marketing templates.
Suggested subjects are “You’re on the BenriCMS Cloud waitlist” and
“Jesteś na liście oczekujących na BenriCMS Cloud”.
Add your organization details and test the unsubscribe links. For new contacts,
configure a one-time list entry automation with separate branches for
`BENRI_LANGUAGE` equal to `en` or `pl`. Skip unknown values.
Test with your own addresses before enabling public signups.

## Website and documentation links

The local app uses `http://docs.benri.localhost:8181` for the documentation;
`--docs-url` changes that destination. Self-hosting actions open its
`/self-hosting/` article, rendered from the repository installation guide.
The product screenshot and its visible demo link open the authenticated editor.
Demo Preview renders the current unsaved page and navigation/footer inside a
popup, without writing to pages or settings. Open in New Tab is disabled, and
standalone preview URLs are rejected in demo mode. The normal editor still
saves before preview and provides its new-tab link.

Audit Log and Email Delivery/SMTP sections are temporarily removed from Admin
Settings in both modes. The backend audit and mail services remain available
to operators.

Preparation and recovery replace only shipped BenriCMS documentation/app URLs
inside saved pages and navigation/footer data. Existing text, layout, custom
URLs and already linked images are preserved. No starter is reapplied over a
visitor's edited page. Both new and retained demos use the configured local
services rather than unavailable public launch addresses.

## Persistence and limits

The app state defaults to `~/.local/state/benri/trial`. Use `--state-dir` with a
private dedicated absolute path to isolate a test. It contains a private SQLite
control database and the [demo manager](../deploy/demos/README.md) project files.
One process holds the app state lock. Do not run operator expiry against its
projects while the app is running.

A random HttpOnly, host-scoped browser cookie identifies the visitor. The
control database stores its hash; unrelated browser sessions cannot open
another visitor's workspace. Refresh or app restart preserves the same demo,
password and expiry. Clearing cookies loses the recovery credential. This is
browser recovery, not Cloud account claiming or cross-device recovery.

During the PostgreSQL 19 upgrade, ready trials on PostgreSQL 17 are replaced
at recovery. Pending trials are replaced when provisioning resumes and failed
ones on retry. The same browser owner gets a fresh starter in the original
language with a new password and lifetime. Edits do not transfer. The old
project stays stopped with its volumes until normal expiry. See the
[demo rollback precautions](../deploy/demos/README.md#postgresql-rollback).

Demos expire up to 24 hours after preparation, including time spent waiting
in the spare pool. By default the app keeps at most six active slots and runs one
provisioning job at a time. `--capacity` sets that bound (maximum ten), and
`--warm-per-language` controls the spare pool (default one). Repeat creation requests reuse the existing project. Failures
can be retried without reseeding user edits or resetting passwords. The expiry
worker runs every minute and uses the signed manager's scoped deletion; failed
cleanup retains state for retry. Expiry erases retained login passwords.

Each project has its own database server/volume, uploads volume, network,
secrets and hostname. CMS/PostgreSQL resource limits come from the manager.
The seeded sample page remains public at its unlisted local address; demo
edits appear only in the authenticated popup and are not published there.
There is no disk quota or backup guarantee in this development fixture.

On Docker versions which omit port publishing on internal-only bridges, the
app forwards a loopback socket to the inspected private container address.
This preserves the runtime's internal network. Only the operator's generated
project name and port are used; visitors cannot provide a backend address.

## Verification

```bash
npm run test:trial
npm run test:demo-manager
node builder/scripts/trial-browser-e2e.mjs
```

The first two commands use disposable state and mock Docker. The browser check
needs Chrome, the running trial app, the trusted image and an available demo
slot. It verifies disabled saving, the demo notice and return link, current
unsaved content inside the popup, disabled new-tab preview, HTTP rejection of
page saves/standalone previews, discarded edits after refresh, responsive EN/PL
layout, and removed Admin Settings sections. Run with `--language pl` for the
Polish flow. Browser profiles contain the fixture's owner cookie; treat them
as private local test data.

The local control service supplies the generated installation setup secret in
an internal `X-Benri-Control-Token` header when maintaining starter content.
Normal authentication and CSRF are still required. This header is never sent
to the browser. Visitor page/site-element writes are denied server-side; the
preview endpoint renders submitted state without saving it. The standard
self-hosted runtime has no such demo restriction.

## Public launch boundary

The public app still needs owned domains/TLS, a separate registrable preview
origin, hardened provisioning workers, storage quotas, abuse controls and a
production identity/recovery design. Account claiming, payments, export and
paid publication are separate launch-plan work. Self-hosted CMS startup and
ordinary editing remain independent of this app.

## Demo appearance controls

The page editor sidebar keeps theme palettes, site colors and catalogue fonts
available in demo mode. These choices update the canvas and popup preview in
browser memory, survive navigation inside Builder and reset on refresh. Palette
changes also update explicit component colors in the preview; individual color
edits made afterward remain visible. Authored content and saved configuration
are unchanged. Custom font uploads and other site administration
are hidden from the demo appearance panel.

Admin settings keeps light/dark/system appearance, language and regional
preferences available. These preferences stay in browser storage, separately
from website appearance. Demo admin settings shows preferences even when a URL
requests the users or security section; those panels are hidden.

Run `node builder/scripts/demo-appearance-browser-e2e.mjs` for an isolated Chrome
check using real Builder components and mocked APIs. It verifies computed theme
colors, a custom color, font selection and navigation dark/light appearance
without configuration writes. This fixture does not verify a deployed demo or
saved page. The live trial browser check above also checks appearance controls
and admin light/dark preferences when a rebuilt trial runtime is available.
