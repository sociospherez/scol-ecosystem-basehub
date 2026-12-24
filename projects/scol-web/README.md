# Solutions Callout production release

The Smart Security homepage is index.html. The earlier homepage is preserved
in corporate.html. See [API.md](API.md) for local testing and private staging.

## Copying this release to the existing server

Use a clean checkout or extract the GitHub archive. In projects/scol-web run

```powershell
node --test test_api.mjs
.\deploy\package.ps1 -Destination "$env:TEMP\ScolRelease"
```

Choose an unused destination. The script prepares two folders without changing IIS.

* **www** contains the reviewed pages, static assets and production web.config.
  Copy its contents over a private copy of the current IIS web root to retain
  older documents and unlinked pages. Keep the previous root for rollback.
  Never expose the whole repository, API folder, tests or live settings in IIS.
* **api** contains server.mjs and a settings example. The existing ScolLive
  task runs Node.js 24 with `--env-file=C:\Apps\ScolLive\live.env server.mjs`
  in `C:\Apps\ScolLive\releases\c3fc4447\site`. Keep the actual settings
  and database in place. Only server.mjs belongs in that task directory.
  Restart ScolLive if the backend changes. Never initialise over live data.

The Solutionscallout site uses IIS URL Rewrite and ARR with a loopback API on
port 8771. Keep HTTPS bindings for solutionscallout.co.uk and www.solutionscallout.co.uk.
The redirect preserves campaign parameters. Keep child applications and their
bindings intact when switching the root. Check both hosts, the assessment,
and both forms after deployment. Revert the root and backend together if needed.

This is a source release. Machine certificates, task credentials, customer
records, IIS bindings and Cloudflare account settings remain outside Git.
