# Private cloud and release runbook

## Supabase

Use the dedicated **Exile** project in the Gregular Free organization. The initial migration has already been applied to the original Exile project. Do not rerun it there. Never repurpose another project. Stop if project creation or hosting requires a paid plan.

For a fresh recovery project, create Exile on Free, enable Data API and leave automatic grants off. Apply the [account migration](supabase/migrations/202612180001_account.sql) then the [simulation queue migration](supabase/migrations/202612260001_architect_jobs.sql) once in order through the SQL editor or migrations CLI. Provision a confirmed email/password user in Authentication, then disable new signups. Check that both the email and Auth UUID belong to the owner. Run the following only for that user in the dedicated project's SQL editor after replacing both values.

```sql
insert into public.exile_owner(user_id)
select id from auth.users
where id = 'REPLACE_WITH_AUTH_UUID'::uuid
and lower(email) = lower('REPLACE_WITH_OWNER_EMAIL')
and email_confirmed_at is not null;
select count(*) as allowed_owners from public.exile_owner;
```

Exactly one owner must be listed. [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) protects all three tables. The owner can read and append events. Clients cannot delete or update history or change membership. The private sequence trigger serializes cursor assignment across writers. Revision collisions stop stale writes. Competing offline edits are retained in the local conflicts log. Use the JSON export to review and explicitly reapply the intended values. The source tag and timestamp identify the submitting client and are not a cryptographically verified audit trail.

The simulation queue is separate from account events. Existing projects with only the account migration need just the simulation migration before publishing this client. The owner can submit, read, cancel or remove runs. An invoker-rights function claims the next available request under the same owner policies. The worker conditionally publishes to its current attempt. No new credentials, storage bucket or scheduled database tasks are required. For rollback, stop the companion and roll back the client. Leave queued work intact.

On Windows, run `uv run python -m exile link` to verify the owner and store the app password with Windows Credential Manager. Enter the project URL, publishable key and Auth user credentials at the local prompts. Use `scripts/worker.env.example` as a reference. The worker reads `%LOCALAPPDATA%\Exile\.env`. Prefer the credential store over the optional environment password. Restarting the linked companion enables uploads of the entire account, including pending local records. To go local only, stop Exile, move that configuration aside and restart with no EXILE_URL environment variable. Changing projects on an already bound SQLite file is rejected.

Only [publishable keys](https://supabase.com/docs/guides/api/api-keys) belong in the browser build. No database passwords, service role keys, user passwords or session tokens belong in Git, Actions variables or Vite settings. The hosted frontend uses in-memory authentication and fetches the account only after owner validation. Its service worker caches the application shell. The Windows companion supplies offline edits and retry. The hosted client needs a connection for data.

## Pages release

The first public release used [totallygregular/Exile](https://github.com/totallygregular/Exile), the `main` branch and the dedicated project's two publishable build variables. The custom domain is already bound and the CNAME is in place. For subsequent approved releases, check the diff, push the reviewed code, run step 5 and verify step 6. Do not recreate any resources.

1. Obtain explicit owner approval for public release. Review all staged files for real account data, local paths and credentials. Use only `https://github.com/totallygregular/Exile.git`. Keep `totallygregular/Gregular` unchanged. Use no paid options.
2. Push the reviewed default branch. Run **Exile checks**. Define repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the dedicated project. In Supabase Auth set the site URL to `https://poe.gregular.org` for launch and restrict redirect URLs to intended destinations.
3. Set Pages Source to GitHub Actions. Configure and save **poe.gregular.org** as the custom domain in this repository **before DNS**. Verify the saved domain in Pages settings. The [GitHub custom domain guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) describes Actions-based domain configuration.
4. With separate DNS approval, inspect Porkbun for conflicts. Add only the CNAME host `poe` targeting `totallygregular.github.io`. Stop on any conflicting record. Preserve the apex, www and all unrelated records. Never change nameservers.
5. Run **Publish Exile** from the default branch with the approval text shown in the workflow. It reruns checks, verifies the Pages domain, validates the public build variables and deploys only `dist` via the [Pages Actions workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). A normal push runs tests only.
6. Verify DNS and TLS, enforce HTTPS when available, test anonymous and owner access in separate browser profiles, and install on a phone. Check sign-out and offline behavior. For rollback, redeploy a known-good reviewed revision. Keep the custom domain bound while DNS points to Pages. Never remove a live binding while leaving dangling DNS.
