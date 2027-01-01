# Solutions Callout website and forms

Use Node.js 24 with built-in SQLite. No package installation is required.
Run these commands in projects/scol-web for a private local review.

```powershell
node --test test_api.mjs
$env:SCOL_PORT = '8770'
$env:SCOL_ORIGINS = 'http://127.0.0.1:8770'
$env:SCOL_DB = Join-Path $env:LOCALAPPDATA 'ScolNodeReview\contacts.sqlite3'
node server.mjs --init
node server.mjs
```

Open http://127.0.0.1:8770/ on the same machine. Use synthetic data.
Initialise only when provisioning storage. Normal startup requires an existing
database. Keep it outside the repository and IIS web root. Never point a test
instance at live data. The public schema supports fresh storage; the optional dashboard adds a separate tracking table without changing enquiry records.

## Private IIS staging

The ScolStaging scheduled task runs Node as Local Service on 127.0.0.1:8769.
The separate IIS site ScolStaging listens on 127.0.0.1:8770 and proxies
requests to that listener using the existing ARR and URL Rewrite modules.
The allowed browser origin is http://127.0.0.1:8770. No public binding is needed.

Under C:\Apps\ScolStaging, iis contains only the proxy configuration,
releases\review\site contains the application, staging.env contains the
three settings above with the internal port set to 8769, and data contains
contacts.sqlite3. Stop the ScolStaging site and scheduled task to take
this preview offline. Preserve the database independently of code updates.

## Form behaviour

Both endpoints require POST, an exact allowed Origin and application/json
up to 20,000 bytes. SCOL_ORIGINS accepts comma-separated origins without
trailing slashes. HTTP is limited to the IPv4 loopback address.

* /api/enquiries accepts name, email, phone, postcode, property, service and optional
  details. It returns a reference after saving the enquiry.
* /api/newsletter accepts email and explicit boolean consent true. Repeated
  signups return the same success response and keep one record per address.

The server sends no mail. The optional staff dashboard below is disabled by default; no public list or lookup endpoint is exposed. WhatsApp
opens separately. The tests run actual form handlers with a simulated document.
Running node test_contact.cjs 8770 http://127.0.0.1:8770 writes synthetic
data to the running preview.

Before public release, review database permissions, backup and restore,
retention, unsubscribe handling, staff access, abuse controls and HTTPS origins.
Local Service is shared by other Windows services. Use a dedicated identity
for live customer data.



## Staff enquiry dashboard (optional)

The server exposes /admin/enquiries and /admin/intelligence only if SCOL_ADMIN_PASSWORD_SHA256 is
set to a 64-character hexadecimal SHA-256 digest. The username is admin.
Generate a random 32-byte password (e.g. with a password manager), store it
in the owner's password manager, and configure only its digest in the private
server environment; never commit credentials. Do not use a memorable password.
The browser uses HTTPS Basic authentication. This is a single-owner account,
not multi-user identity management; browser credentials may persist until the
browser session is closed. Failed authentication attempts are throttled (ten per minute, global), and valid owner credentials remain usable. For production use, verify HTTPS end to end and that IIS ARR
forwards Authorization. Add an upstream rate limit or identity-aware access policy if the dashboard is expanded to more users. Never enable it on a public HTTP endpoint.

A separate enquiry_tracking table is created on startup only when enabled.
Existing enquiries show as New enquiry by default; status and payment are
separate so a completed job can still await payment. The dashboard supports
reference search, status filter, assignment and internal notes. It does not send emails, take payments or schedule jobs. Keep SQLite private. Back up the
database and configuration before enabling, verify unauthenticated requests
return 401 (or 404 while disabled), test with synthetic data in staging, and
verify that the public enquiry form remains functional. Do not enable until
the owner approves authentication and deployment.

Run node --test test_admin.mjs to test private access and status persistence
using a temporary database.


## Community security intelligence (staff-only)

Open /admin/intelligence from the Enquiries page. It shares the same staff
credentials, HTTPS-only IIS routing, authentication throttle and no-store
headers. The deployment packaging script copies intelligence.html into the
private API directory, not the public web root. Deploy the updated web.config,
server.mjs, admin.mjs and intelligence.html together, then restart the API.
No new database tables or credentials are needed.

The dashboard includes a six-month snapshot from Police.uk (May–October 2026)
and generalised ONS December 2025 district boundaries, including a separate
St Edward's ward focus within Havering. Refresh checks the latest published
month and downloads public burglary and vehicle-crime records directly to the
staff browser; no staff credentials are sent to Police.uk. Only aggregate
district/month/category counts persist in browser storage or CSV exports.
No individual incidents, victim names, or details from the enquiry database
are displayed. The refresh needs internet access to https://data.police.uk;
if requests fail, matching cached months remain available and missing data
is marked. Counts are approximate, not population-adjusted risk measures.

After deployment verify HTTPS, unauthenticated access (401, or 404 if disabled),
authenticated Enquiries and Intelligence navigation, export and refresh.
Run `node --test test_admin.mjs` to verify shared authentication, private
routing and read-only Intelligence access.

## Phone and optional WhatsApp alert

Existing database files gain a nullable phone column via a non-destructive startup migration; old records show Not provided. New enquiries require name, postcode, email, phone, property and service. Phone accepts common international formatting with 7–15 digits.

Optional WhatsApp owner notifications are disabled unless the private runtime environment has the Meta Cloud API token, sending phone ID, fixed owner recipient number (international digits only), approved template name, and API version configured. Use an approved template with one body text parameter (the enquiry reference), e.g. "New enquiry received: {{1}}. View your secure dashboard: https://solutionscallout.co.uk/admin/enquiries". No customer name, phone, email, postcode or details are sent. The sender must be a registered WhatsApp Business Platform number separate from the receiving account. Confirm the owner recipient and Meta template approval before enabling. Never put the token in the repository.

The server commits the enquiry and (if configured) its notification queue entry in one SQLite transaction; the background worker runs independently of the HTTP response. It does not silently retry ambiguous delivery failures to avoid duplicates. The dashboard displays queued, sending, accepted by the API (not delivery confirmation), failed, or uncertain. Old enquiries are not sent when notifications are later enabled. Existing forms and QR receipts are unchanged except for the requested phone field.


## Optional mobile push alerts (ntfy)

With SCOL_PUSH_TOPIC set to scol- followed by 48 random lowercase hex digits,
the backend queues one generic alert for each new enquiry. SCOL_PUSH_DAILY_LIMIT
defaults to 100 per UTC day (valid range 1–200); enquiries always continue to be
saved. The worker sends to ntfy.sh and shows accepted, failed, uncertain or
limited state in the authenticated dashboard. Accepted means ntfy accepted the
publish request, not confirmed handset delivery. No references, names, numbers,
addresses or other customer content are included. The notification links to the
authenticated dashboard. The topic is unlisted and unguessable but the free
hosted service does not authenticate access to it: keep it secret and rotate if
disclosed. ntfy may retain generic alerts temporarily, impose rate limits or
experience outages; the dashboard is the source of truth. No account needed.
Keep the topic in the restricted server environment only. The admin dashboard
shows the subscription instructions after authentication. WhatsApp remains a
separate optional future integration and is not enabled by this feature.

Run node --test test_push.mjs to verify queue behaviour with mocked delivery.
