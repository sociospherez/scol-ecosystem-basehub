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
instance at live data. The schema supports fresh storage and does not migrate
existing records.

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

* /api/enquiries accepts name, email, postcode, property, service and optional
  details. It returns a reference after saving the enquiry.
* /api/newsletter accepts email and explicit boolean consent true. Repeated
  signups return the same success response and keep one record per address.

The server sends no mail and exposes no list or lookup endpoint. WhatsApp
opens separately. The tests run actual form handlers with a simulated document.
Running node test_contact.cjs 8770 http://127.0.0.1:8770 writes synthetic
data to the running preview.

Before public release, review database permissions, backup and restore,
retention, unsubscribe handling, staff access, abuse controls and HTTPS origins.
Local Service is shared by other Windows services. Use a dedicated identity
for live customer data.
