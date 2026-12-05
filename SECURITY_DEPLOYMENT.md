# FitBreak production security runbook

The app enforces strong signup passwords, generic authentication errors, per-IP and
per-account rate limits, ownership checks, admin-only knowledge ingestion with MFA,
upload signature/size checks, restricted CORS, CSRF origin checks, security headers,
request-size limits and PII-safe audit events.

## Required production configuration

1. Set `APP_ENV=production`, `FORCE_HTTPS=true`, `COOKIE_SECURE=true`,
   `COOKIE_SAMESITE=none` for Vercel and Render on different sites, or
   `COOKIE_SAMESITE=lax` for HTTPS domains under the same site. Use the exact
   `FRONTEND_URL`, `ALLOWED_ORIGINS` and `ALLOWED_HOSTS`. Configure
   `FORWARDED_ALLOW_IPS` with the trusted proxy addresses or CIDRs for Uvicorn.
   Use the publishable or legacy anon key in `SUPABASE_KEY`.
2. In Supabase Auth enable: minimum 8-character passwords, leaked-password
   protection, email verification and JWT expiry at most one hour. When the
   administrator also needs `app_metadata.role=admin` and an MFA session.
   `ADMIN_EMAILS` can further restrict that role. Keep
   `SUPABASE_SERVICE_ROLE_KEY` exclusively in the Render secret store.
3. Configure `REDIS_URL` for durable chatbot quotas and distributed rate limits.
   Configure Gemini or Groq. Render should use `/ready` to check PostgreSQL and
   Redis, with `/health` reserved for liveness. Verify provider access separately.
4. Terminate TLS at the host and redirect HTTP there as well. Test the deployed domains
   with Mozilla Observatory, SecurityHeaders.com and SSL Labs.
5. Enable encrypted daily backups and point-in-time recovery in Supabase. Perform and
   record a restore drill quarterly. Application code cannot enable provider backups.
6. Send `fitbreak.audit` JSON logs to a restricted sink. Alert on bursts of 401, 403,
   429 and 500. Never ingest bodies, JWTs, passwords or raw email addresses.
7. Run in CI before every deploy. Build the Vercel project from `frontend` on
   Node 24 with `VITE_API_URL` set to the matching HTTPS API origin.

   ```text
   npm ci
   npm run lint
   npm run build
   npm audit --omit=dev
   pip-audit -r requirements.txt
   gitleaks git --redact
   semgrep --config p/owasp-top-ten api frontend/src
   ```

8. Run OWASP ZAP against staging. For multi-instance production, move uploaded medical
   documents to a private S3/R2/Supabase bucket, enable malware scanning, random names,
   no public execution and a separate download domain.

## Infrastructure evidence

Keep screenshots or exported settings for TLS, MFA/password/JWT policy, RLS, backup
retention and restore tests, monitoring alerts, and the latest SAST/SCA/DAST reports.
These controls cannot be marked complete from source code alone.

## Database rollout

1. Compare a staging copy's column types, foreign keys, required fields and table
   grants with the SQL in `api/migrations/20261204_production_transactions.sql`.
   Verify the seed boss with ID 1, the item catalog, and the Storage buckets.
   Have the Supabase owner retain an encrypted backup and verify restoration.
2. On staging, apply `api/migrations/20261128_team_roster_rpc.sql` if the roster
   RPC is missing, then apply `api/migrations/20261204_production_transactions.sql`.
   The new migration includes additive columns for the current application.
   Review the older data-minimization migration independently because it
   clears values and drops legacy columns and tables.
3. Deploy the matching backend and frontend. With two disposable accounts on
   different teams, verify signup and recovery, cross-account read isolation,
   exercise completion, purchase, raid rewards, health confirmation and clearing,
   export and permanent account deletion. Test with restrictive browser cookie
   settings, and use same-site custom domains if cross-site refresh is blocked.
4. Schedule a coordinated backend/database release. The new migration removes
   direct authenticated writes on tables used by the previous backend, so a
   standalone migration can break the old deployment. Restore database grants
   and policies together with the old application if an emergency rollback is
   required. Rehearse that rollback on staging.

For development from the repository root, start the API with
`python -m uvicorn --app-dir api app.main:app --host 127.0.0.1 --port 8000`.
