# Deploy the hosted edition

The GitHub source is **blacksheep-io/FRAUDNET-X**. Vercel serves the public page and React application. An API relay on that same web origin forwards calls to FastAPI on Render. PostgreSQL on Neon holds accounts, session digests, datasets, case evidence and audits. The JSON scoring artifact travels with the Git revision. A redeploy of the web service can replace its whole filesystem safely.

## Hosting choice and reliability

| Component | Selected service | Operational limit |
| --- | --- | --- |
| Web and API relay | Existing Vercel project, fraudnet-x | Keep deployment within the account’s free allowances. Each request through a Vercel Function has a payload ceiling. |
| Python API | Render Free web service | After 15 minutes idle, the next request wakes the service. Allow about a minute. A free instance can restart and its filesystem is ephemeral. |
| Investigation data | Neon Free PostgreSQL | Data persists when compute suspends. Monitor database size and monthly compute/transfer quotas. Export independent backups. |

Railway supports a long-running Python process, but its free plan meters resource credits. A continuously allocated API and database can exhaust those credits. Render Free PostgreSQL expires after 30 days. Neon Free has no trial end date. These free tiers suit an academic demonstration with synthetic records and variable first-request latency. They do not provide an uptime commitment for time-critical investigations. [Render Free](https://render.com/docs/free) · [Railway pricing](https://docs.railway.com/pricing/plans) · [Neon plans](https://neon.com/pricing) · [Vercel limits](https://vercel.com/docs/functions/limitations)

## Provision and connect

1. In the Neon Free console, create a dedicated project/database close to the selected Render region. Copy its **direct** PostgreSQL connection URL with TLS for this small single-process service. Use a project-specific database role. Keep its password in a password manager.
2. Authorize the Render GitHub app for this private repository. In [Render Blueprints](https://dashboard.render.com/blueprint/new?repo=https%3A%2F%2Fgithub.com%2Fblacksheep-io%2FFRAUDNET-X), select the repository and `main`. The root `render.yaml` declares one **free** Python web service and no database resource. Choose Free. Set `DATABASE_URL` as a secret. Set `FRAUDNET_APP_ORIGINS` to the exact browser origin, initially `https://fraudnet-x.vercel.app`. Choose `FRAUDNET_DEMO_ENABLED=true` only to allow isolated synthetic demos. Deploy. The process runs versioned migrations before listening and serves database readiness at `/healthz`. Copy the actual HTTPS service origin from the dashboard.
3. In Vercel open **fraudnet-x → Settings → Environment Variables**. Set `FRAUDNET_API_ORIGIN` to that Render HTTPS origin in **Production**. It is read only by the relay. Redeploy from the reviewed Git revision to apply it. Never give the browser a database URL. Node and npm build from `frontend/`, run `npm ci` and `npm run build`, and publish `dist/`. Routing and security headers are versioned in `frontend/vercel.json`.
4. Create a named administrator through a trusted operator terminal with access to the database. Install `backend/requirements.txt` in a virtual environment, set the secret in the process environment and run `python -m backend.cloud_admin create-user operator --role administrator`. The password is prompted. Use the same CLI with `reset-password USERNAME` for recovery. Render Free may have no interactive shell; an authorized local terminal with TLS access to Neon works. Remove secret environment variables from the terminal when finished.
5. Validate in a clean browser. Visit the landing page, paste a protected case URL while signed out, and check that login is required. Verify an anonymous GET of `/api/workspace` returns 401. Sign in, load synthetic transfers, score a batch, open a case, record evidence and export it. Repeat the report request after logout and verify it returns 401. A database-backed health check and a saved case visible after restarting the API validate persistence. Record deployment URLs, commit, test date and results in the QA report.

## Origins and environments

| Variable | Location | Meaning |
| --- | --- | --- |
| DATABASE_URL | Render secret | TLS PostgreSQL connection string. Migrations and service use the same database. |
| FRAUDNET_APP_ORIGINS | Render | Comma-separated exact HTTPS browser origins allowed to write. |
| FRAUDNET_API_HOSTS | Render, optional for ordinary Render hostname | Comma-separated API hostnames for custom endpoints. Render supplies RENDER_EXTERNAL_HOSTNAME automatically. |
| FRAUDNET_DEMO_ENABLED | Render | Explicit opt-in to isolated, synthetic sign-ins. |
| FRAUDNET_API_ORIGIN | Vercel Function, Production | Actual upstream HTTPS origin with no path or query. Missing value closes the API with HTTP 503. |
| VITE_APP_ORIGIN, VITE_PUBLIC_ORIGIN | Vercel build, optional | Set both once the root and app domains are owned, assigned to this project and verified. |
| FRAUDNET_DB | Portable only | Optional SQLite file path. |

The provider domain uses `/`, `/signin` and `/app/…`. With an owned domain, add the apex and app subdomain in Vercel, apply the DNS records Vercel supplies, verify both certificates and set the two frontend origin variables. Allow the app origin at the API. Cookies are host-only. Each preview should use a separate API and database or leave the upstream unset. Never add a wildcard preview origin to production. The Windows archive always uses local, same-origin HTTP.

## Release, recovery and logging

Vercel follows the production branch; use a GitHub branch and pull request to review a change, inspect the preview and run tests before merging. Render deployments are manual by default. For a cross-service change deploy a backwards-compatible database migration and API first, then release the frontend. Verify the saved-case workflow after each layer. To roll back software, redeploy the prior known-good Git revision on each host after reviewing schema compatibility. Preserve newer data. A destructive schema change needs its own database backup and recovery plan.

Back up the cloud database periodically with PostgreSQL’s `pg_dump --format=custom --file=fraudnet.dump` using a secure PostgreSQL service/profile or process environment for credentials. Encrypt backups and restrict access. Test `pg_restore --exit-on-error --no-owner --dbname=RECOVERY_DB fraudnet.dump` into a fresh database before considering a backup usable. Keep backups outside Git. Monitor provider error logs, health failures, usage and response times. Never include passwords, uploaded CSVs, session cookies or database URLs in support reports.
