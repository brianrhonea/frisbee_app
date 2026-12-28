# Deploying the API to Cloud Run

The API (`apps/api`) runs as the Cloud Run service **`api`** in each
Firebase project, next to Firestore, under its own service account
(ARCHITECTURE.md §8, §11). No service-account key files: the service uses
its Cloud Run identity through Application Default Credentials.

| | dev | prod |
|---|---|---|
| Project | `frisbee-app-brianrhonea-dev` | `frisbee-app-brianrhonea` |
| Deployed from | usually `development` | `main` |
| Approval | none | GitHub `prod` environment reviewers |

Pieces:
- `apps/api/Dockerfile`: multi-stage pnpm build; the default target `api`
  is slim Node 22 running `node dist/server.js` as the `node` user on
  `$PORT`. Target `media` adds ffmpeg for the video-transcode job.
- `/.dockerignore`: an allow-list. Only the root manifests,
  `packages/shared` and `apps/api` are sent to the build; `apps/mobile`,
  `apps/web`, `firebase/`, secrets and native Firebase files never are.
- `apps/api/deploy/service.yaml`: the whole Cloud Run configuration
  (scaling, probes, env vars, service account). Change it there, not in the
  console; the next deploy would undo console edits.
- `.github/workflows/deploy-api.yml` → **Deploy API**, and
  `rollback-api.yml` → **Roll back API**; both use `_deploy-api.yml`.

## Deploying

Actions → **Deploy API** → Run workflow → pick `dev` or `prod` and a ref.
It runs the API and shared tests, builds the image, pushes it to Artifact
Registry (`<region>-docker.pkg.dev/<project>/stall10/api:<commit>`),
applies `service.yaml`, sends all traffic to the new revision, checks
`/health`, `/ready` and that an unauthenticated `POST /v1/teams` gets a 401,
then tags the commit `api-release-<env>-<time>`. The tag's message records
the image digest. The run summary shows the service URL.

Environment variables on the service:

| Variable | From | Default |
|---|---|---|
| `FIREBASE_PROJECT_ID` | the environment | |
| `ENFORCE_APP_CHECK` | repo variable `API_ENFORCE_APP_CHECK_DEV` / `_PROD` | `false` |
| `ACCOUNT_GATE_MODE` | repo variable `API_ACCOUNT_GATE_MODE_DEV` / `_PROD` | dev: `report`; prod: `enforce` |
| `CORS_ORIGINS` | repo variable `API_CORS_ORIGINS_DEV` / `_PROD` | dev: `http://localhost:3000`; prod: none |
| `TRUST_PROXY_HOPS` | `service.yaml` | `1` (Cloud Run's front end; `2` behind a Firebase Hosting rewrite) |
| `LOG_LEVEL` | `service.yaml` | `info` |

**Photo uploads.** `/v1/uploads` exists only when `STORAGE_BUCKET` is set
(`service.yaml` sets `<project>.firebasestorage.app`). Browsers PUT photos
straight to the bucket with the signed URL, so the bucket needs CORS for the
website, once per project:

```
gcloud storage buckets update gs://frisbee-app-brianrhonea-dev.firebasestorage.app --cors-file=apps/api/deploy/storage-cors.dev.json
gcloud storage buckets update gs://frisbee-app-brianrhonea.firebasestorage.app --cors-file=apps/api/deploy/storage-cors.prod.json
```

The API's service account needs `roles/storage.objectAdmin` on the bucket
and `roles/iam.serviceAccountTokenCreator` on itself (to sign the URLs).

`CORS_ORIGINS` is comma-separated. A `*` matches one host label or port,
e.g. `https://dev.stall10.app,https://frisbee*-brian-honeas-projects.vercel.app` for
the dev site and Vercel previews (prod: `https://stall10.app`), or `http://localhost:*` for any local port. Leaving prod
empty means no website can call the API from a browser (the apps don't
need CORS).

After the first deploy, check `TRUST_PROXY_HOPS`: call `<url>/health` and
compare the `remoteAddress` in its "incoming request" log line with your
own public IP. If it shows a Google address instead, raise the value.

Other optional repository variables: `API_REGION` (default `us-central1`),
`API_MAX_INSTANCES_DEV` / `_PROD` (3 / 10).

## Account gate and production guards

The account gate (`docs/specifications/contracts/account-gate.md`) refuses
writes from accounts that are under 18 (no `ageOk` claim), have an
unverified email, or haven't agreed to the current Terms. `report` only
logs `account_incomplete` and lets the write through; `enforce` returns
403 `account_incomplete`. `_deploy-api.yml` sets it per environment from
`API_ACCOUNT_GATE_MODE_DEV` / `_PROD`; `service.yaml` carries
`ACCOUNT_GATE_MODE: "${ACCOUNT_GATE_MODE}"`.

Guards (all fail loudly, none can be bypassed by a console edit):

- **Prod deploy** fails unless `API_ENFORCE_APP_CHECK_PROD` is `true` and
  the gate mode is `enforce` (the prod default). Dev's defaults are
  unchanged (App Check off, gate `report`).
- **The API itself** (`startup_env.ts`) refuses to start for the prod
  project unless `ACCOUNT_GATE_MODE=enforce`, and for any deployed project
  when it is unset or misspelled. `enforce` also needs
  `PERSONAL_DETAILS_KMS_KEY`, or the API won't start.

Order for turning enforcement on in an environment:

1. Run the claims backfill so existing accounts hold `ageOk` and `terms`:
   `pnpm --filter @stall10/api exec tsx src/scripts/backfill_claims.ts --project <project>`
   (dry run; add `--apply` to write; run the dry run again and expect 0
   changed). It needs Application Default Credentials that can list Auth
   users, set custom claims, read Firestore and use the KMS key, and
   `PERSONAL_DETAILS_KMS_KEY` set to the same value the API runs with. It
   exists (`apps/api/src/scripts/backfill_claims.ts`) but **refuses any
   project except dev and `demo-*` with both emulators**. For prod, existing
   accounts get their claims lazily the first time the updated app or
   website calls `GET /v1/me/personal/status` (contract section 5);
   running the script against prod needs a deliberate, owner-approved
   change to that guard.
2. Make sure the KMS key exists and `PERSONAL_DETAILS_KMS_KEY` is in
   `service.yaml` (setup step 4). The key path is already wired there.
3. Set the repository variable `API_ACCOUNT_GATE_MODE_<ENV>` to `enforce`
   (prod needs nothing: it defaults to `enforce`) and deploy.
4. Prod only: register the Android, iOS and web apps for App Check in the
   Firebase console (Play Integrity / App Attest / reCAPTCHA), confirm
   dev has run with `API_ENFORCE_APP_CHECK_DEV=true` without refusals,
   then set `API_ENFORCE_APP_CHECK_PROD=true`. Until then prod deploys
   fail on purpose.

Rolling back to a release whose `service.yaml` still hard-codes
`ACCOUNT_GATE_MODE: "report"` is refused: the deploy workflow (also when
called by Roll back API) checks the rendered `service.yaml` for prod
(`apps/api/deploy/check-prod-render.sh`) and fails unless it sets
`ACCOUNT_GATE_MODE` to `enforce` and `ENFORCE_APP_CHECK` to `true`. For
such a rollback use the traffic switch below (`update-traffic`) instead.
The older image would not refuse to start either: the startup check
exists only in images built after it was added.

## Rolling back

- **One click:** Actions → **Roll back API** → pick the environment, and
  leave *release* empty for the release before the latest, or name an
  `api-release-<env>-<time>` tag. It redeploys that release's image by
  digest (no rebuild) with that commit's `service.yaml`.
- **Instantly, from a terminal:** send traffic back to an earlier revision.
  The next deploy moves traffic to the newest revision again.

  ```sh
  gcloud run revisions list --service api --region us-central1 --project <project>
  gcloud run services update-traffic api --to-revisions <revision>=100 \
    --region us-central1 --project <project>
  ```

Data written since isn't touched. To switch the app off the API without a
build, use the `use_api_*` flags in `meta/flags`.

## One-time setup (per project)

Run these once for dev, then again for prod. You need `gcloud` signed in as
a project owner (`gcloud auth login`). In Git Bash:

```sh
PROJECT=frisbee-app-brianrhonea-dev   # then: frisbee-app-brianrhonea
REGION=us-central1
REPO=brianrhonea/frisbee_app          # GitHub owner/repo
gcloud config set project "$PROJECT"
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
```

### 1. Check the region

The API should run in Firestore's region (or the nearest Cloud Run region
for a multi-region database):

```sh
gcloud firestore databases describe --database='(default)' --format='value(locationId)'
```

`nam5` (US multi-region) or `us-central1` → keep `us-central1`. Anything
else → use the matching region in the commands below and set the
repository variable `API_REGION` to it.

### 2. Enable the APIs

```sh
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  iam.googleapis.com \
  iamcredentials.googleapis.com \
  sts.googleapis.com \
  firestore.googleapis.com \
  identitytoolkit.googleapis.com \
  firebaseappcheck.googleapis.com \
  storage.googleapis.com
```

(`iamcredentials` signs Storage upload URLs; `sts` is for Workload
Identity Federation.)

### 3. Artifact Registry repository

```sh
gcloud artifacts repositories create stall10 \
  --repository-format=docker --location="$REGION" \
  --description="Stall 10 container images"
```

Keep storage small (images are ~100 MB; rollbacks need recent ones):

```sh
cat > /tmp/cleanup.json <<'EOF'
[
  { "name": "keep-recent", "action": { "type": "Keep" },
    "mostRecentVersions": { "keepCount": 15 } },
  { "name": "delete-old", "action": { "type": "Delete" },
    "condition": { "olderThan": "2592000s" } }
]
EOF
gcloud artifacts repositories set-cleanup-policies stall10 \
  --location="$REGION" --policy=/tmp/cleanup.json --no-dry-run
```

### 4. The runtime service account

The identity the API runs as, with only what it uses:

```sh
RUNTIME_SA="api-runtime@$PROJECT.iam.gserviceaccount.com"
gcloud iam service-accounts create api-runtime --display-name="Stall 10 API (Cloud Run)"

# Firestore reads and writes.
gcloud projects add-iam-policy-binding "$PROJECT" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/datastore.user
# Firebase Auth: getUser today; account changes as features move to the API.
gcloud projects add-iam-policy-binding "$PROJECT" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/firebaseauth.admin
# App Check token verification.
gcloud projects add-iam-policy-binding "$PROJECT" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/firebaseappcheck.tokenVerifier
```

`roles/firebaseauth.admin` is there so endpoints that change accounts
(custom claims, deleting users) work as they move over. For now the API
only reads users, so `roles/firebaseauth.viewer` would be enough if you
prefer the tighter role; verifying ID tokens needs no role.

Storage (for the media pipeline, ARCHITECTURE.md §6): object admin on the
project's bucket only, and permission to sign URLs as itself:

```sh
gcloud storage buckets list --format='value(name)'   # usually $PROJECT.firebasestorage.app
BUCKET="$PROJECT.firebasestorage.app"                # or $PROJECT.appspot.com on older projects
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/storage.objectAdmin
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/iam.serviceAccountTokenCreator
```

The website's server key (`WEB_SERVER_KEY`, see `apps/web/README.md`): a
random value in Secret Manager that only `api-runtime` can read. The
service reads it at deploy time, so create it before the first deploy. Put
the same value in Vercel's `WEB_SERVER_KEY` (dev key on Preview, prod key
on Production); never commit it.

```sh
gcloud services enable secretmanager.googleapis.com
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create web-server-key --data-file=-
gcloud secrets add-iam-policy-binding web-server-key --member="serviceAccount:$RUNTIME_SA" --role=roles/secretmanager.secretAccessor
gcloud secrets versions access latest --secret=web-server-key   # copy into Vercel
```

Personal details (`/v1/me/personal`, `apps/api/src/personal`) are
encrypted with a Cloud KMS key that only `api-runtime` may use. Create it
before deploying, or saving details fails. Key rings and keys can't be
deleted, so check the names first. Dev was set up on 2026-11-13; prod is
not yet.

```sh
gcloud services enable cloudkms.googleapis.com
gcloud kms keyrings create stall10 --location us
gcloud kms keys create personal-details --keyring stall10 --location us   --purpose encryption --rotation-period 365d --next-rotation-time <a date a year out>
gcloud kms keys add-iam-policy-binding personal-details --keyring stall10 --location us   --member="serviceAccount:$RUNTIME_SA" --role=roles/cloudkms.cryptoKeyEncrypterDecrypter
```

`deploy/service.yaml` sets `PERSONAL_DETAILS_KMS_KEY` to this key. To run
the API locally against dev, grant your own account the same role on the
dev key (only dev: nobody's account should hold it in prod) and set
`PERSONAL_DETAILS_KMS_KEY` in `.env`. Old key versions stay enabled after
rotation so older records still open; don't disable or destroy them.

### 5. The deployer identity (GitHub Actions)

**Recommended: Workload Identity Federation (no key in GitHub).** GitHub's
short-lived OIDC token is exchanged for a deployer service account, only
for this repository (and, for prod, only for jobs in the approved `prod`
environment):

```sh
DEPLOYER_SA="api-deployer@$PROJECT.iam.gserviceaccount.com"
gcloud iam service-accounts create api-deployer --display-name="GitHub Actions: deploy the API"

gcloud iam workload-identity-pools create github \
  --location=global --display-name="GitHub Actions"

# dev:
CONDITION="assertion.repository == '$REPO'"
# prod instead (only jobs that passed the prod environment's approval):
# CONDITION="assertion.repository == '$REPO' && assertion.environment == 'prod'"

gcloud iam workload-identity-pools providers create-oidc frisbee-app \
  --location=global --workload-identity-pool=github \
  --display-name="frisbee_app repo" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.environment=assertion.environment" \
  --attribute-condition="$CONDITION"

gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER_SA" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"

# The value for the GCP_WIF_PROVIDER_DEV / _PROD repository variable:
gcloud iam workload-identity-pools providers describe frisbee-app \
  --location=global --workload-identity-pool=github --format='value(name)'
```

Then in GitHub → Settings → Secrets and variables → Actions → **Variables**:

| Variable | Value |
|---|---|
| `GCP_WIF_PROVIDER_DEV` / `_PROD` | the provider name printed above (`projects/<number>/locations/global/workloadIdentityPools/github/providers/frisbee-app`) |
| `GCP_DEPLOYER_SA_DEV` / `_PROD` | `api-deployer@<project>.iam.gserviceaccount.com` |

**Or: the existing key secret.** Without those variables the workflow signs
in with `FIREBASE_SA_DEV` / `_PROD`, the keys the backend deploy uses. Then
give that account the roles below instead (`DEPLOYER_SA=<its email>`, the
`client_email` in the key). This works without the setup above but keeps a
long-lived key in GitHub; prefer WIF.

Either way, the deployer gets only what deploying needs:

```sh
# Deploy and update Cloud Run services (not IAM on them).
gcloud projects add-iam-policy-binding "$PROJECT" \
  --member="serviceAccount:$DEPLOYER_SA" --role=roles/run.developer
# Push images to this one repository.
gcloud artifacts repositories add-iam-policy-binding stall10 --location="$REGION" \
  --member="serviceAccount:$DEPLOYER_SA" --role=roles/artifactregistry.writer
# Run the service as api-runtime ("act as" that account only).
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:$DEPLOYER_SA" --role=roles/iam.serviceAccountUser
```

### 6. Create the service and make it public

The API does its own auth (Firebase ID tokens), so Cloud Run must let
every request through. Create the service once with Google's sample image,
under the runtime account, and allow unauthenticated calls; the first
**Deploy API** run then replaces the image and configuration:

```sh
gcloud run deploy api --region="$REGION"   --image=us-docker.pkg.dev/cloudrun/container/hello   --service-account="$RUNTIME_SA" --min-instances=0 --max-instances=1   --allow-unauthenticated
```

(If this says the policy can't be set, run
`gcloud run services add-iam-policy-binding api --region="$REGION" --member=allUsers --role=roles/run.invoker`.)
Then run **Deploy API** for this environment.

### 7. Point the app and the website at it

```sh
gcloud run services describe api --region="$REGION" --format='value(status.url)'
# e.g. https://api-<hash>-uc.a.run.app
```

- **App, local:** set `"API_BASE_URL"` in `apps/mobile/secrets.local.json`
  (dev URL) and `apps/mobile/secrets.prod.local.json` (prod URL).
- **App, Codemagic:** base64-encode each updated file again and replace
  `SECRETS_LOCAL_JSON` in the `frisbee_secrets_dev` / `frisbee_secrets`
  groups (docs/ios-release.md, step 4).
- **Website (Vercel):** project → Settings → Environment Variables →
  `API_BASE_URL` (and `NEXT_PUBLIC_API_BASE_URL`, for browser calls) = the
  prod URL for Production, the dev URL for Preview and Development, plus
  `WEB_SERVER_KEY` from step 4. Add the site's origins to `API_CORS_ORIGINS_PROD`
  / `_DEV` and redeploy the API.

The app keeps writing Firestore directly until a build has
`API_BASE_URL`; the `use_api_*` flags in `meta/flags` turn the API path
off again without a build.

## Logs

The API writes one JSON line per event with `severity` and `message`, and
groups each request's lines under its trace.

- Console: Cloud Run → `api` → **Logs**, or Logs Explorer with
  `resource.type="cloud_run_revision" resource.labels.service_name="api"`.
- Terminal:

  ```sh
  gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="api"' \
    --project <project> --limit 50 --freshness 1h
  # errors only: add AND severity>=ERROR
  ```

## Cost

- **One instance always warm** (`minScale: "1"`, set 2026-12-04 after the
  first request after idle took 10 s on dev): no cold start for visitors.
  An idle instance is billed at Cloud Run's lower idle rate: about $10 a
  month for 1 vCPU / 512Mi in us-central1 (see Cloud Run pricing:
  https://cloud.google.com/run/pricing). Set `minScale: "0"` in
  `service.yaml` to scale to zero again (no idle charge; a cold start of
  about 1-10 s on the first request; startup CPU boost is on).
- **CPU only during requests** (request-based billing). Cloud Run's free
  tier (per billing account, per month: about 2 million requests,
  180,000 vCPU-seconds and 360,000 GiB-seconds) should cover dev and early
  prod. Check https://cloud.google.com/run/pricing before relying on it.
- `maxScale` (3 dev, 10 prod) caps the bill if something floods the API; at
  80 concurrent requests per instance that's 240 / 800 requests in flight.
- **Artifact Registry**: storage beyond the free 0.5 GB is about
  $0.10/GB-month; the cleanup policy above keeps it to recent images.
- Firestore, Auth and Storage usage is billed as it is today
  (firebase/docs/cloud-limits.md); the API doesn't add reads beyond what
  the app did.

## Meetings and voice (LiveKit)

The website gets meeting and voice-channel tokens from the API
(`POST /v1/teams/:teamId/meetings/:meetingId/token` and
`POST /v1/teams/:teamId/voice-rooms/:roomId/token`, `src/meetings`). They
sign with the same LiveKit project as the `meetings` Cloud Functions, so
the API needs the same three values as environment variables:
`LIVEKIT_URL` (`wss://…`), `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`.
Until all three are set, those two routes answer 412 "Meetings aren't set
up here yet."; every other route, including scheduling meetings, works
without them. Never put the values in the repo, `service.yaml` or a
workflow: they live in Secret Manager.

`firebase functions:secrets:set LIVEKIT_API_KEY` (and so on) stores them
in the project's Secret Manager under those same names, so a project whose
meetings functions are deployed should have them already (not checked for
dev; prod isn't set up yet). Check, then let `api-runtime` read them:

```sh
gcloud secrets list --project="$PROJECT" --filter="name~LIVEKIT"
for s in LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET; do
  gcloud secrets add-iam-policy-binding "$s" --project="$PROJECT"     --member="serviceAccount:$RUNTIME_SA" --role=roles/secretmanager.secretAccessor
done
```

(If a project has none yet, create each with
`printf %s "<value>" | gcloud secrets create LIVEKIT_URL --data-file=-`,
values from the LiveKit Cloud project's settings, and set the functions'
copies with `firebase functions:secrets:set`.)

Only after that, add these under `env:` in `deploy/service.yaml` (a
reference to a secret that doesn't exist or can't be read fails the
whole revision, not just meetings, so it isn't there yet):

```yaml
            # LiveKit for meeting and voice tokens (DEPLOY.md, "Meetings and
            # voice"): the meetings functions' secrets.
            - name: LIVEKIT_URL
              valueFrom:
                secretKeyRef:
                  name: LIVEKIT_URL
                  key: latest
            - name: LIVEKIT_API_KEY
              valueFrom:
                secretKeyRef:
                  name: LIVEKIT_API_KEY
                  key: latest
            - name: LIVEKIT_API_SECRET
              valueFrom:
                secretKeyRef:
                  name: LIVEKIT_API_SECRET
                  key: latest
```

Values are trimmed, as the callables trim them, so a secret saved with a
trailing newline still works. Rotating the key in LiveKit means a new
version of each secret and a new revision (deploy again); tokens already
handed out last up to 6 hours. Locally, put the dev values in the
gitignored `apps/api/.env` (`.env.example` lists the names).

## Payments (Stripe Connect)

Online payments for tournament fees (`src/payments`) need a Stripe
account for Hylite (the platform) with Connect turned on. Since 0.47.0
Hylite collects every payment on its own account and transfers each
host's fee once the event is over (separate charges and transfers).
Until the API has `STRIPE_SECRET_KEY`, a webhook secret and a return
address (`PAYMENTS_RETURN_URL`, else `WEB_SITE_URL`), the payment routes
say payments aren't set up and the app and website hide them.

**Payments on or off per environment.** Cloud Run secret references can't
be optional, so `deploy/service.yaml` does not list the Stripe secrets; the
deploy workflow adds `deploy/stripe-secrets.yaml` (the three secret
references) only when the repository variable `API_PAYMENTS_DEV` /
`API_PAYMENTS_PROD` is `on`. Default: `on` for dev, `off` for prod. Off, the
service starts with payments off and needs no Stripe secrets. To turn
production payments on, create the three secrets (below) and set
`API_PAYMENTS_PROD=on`, then deploy.

**Startup checks** (`src/startup_env.ts`). When deployed (`NODE_ENV=production`,
which the image sets, or Cloud Run's `K_SERVICE`), the API refuses to start
unless `FIREBASE_PROJECT_ID` is set; it no longer falls back to the dev
project. A live Stripe key (`sk_live_`/`rk_live_`) is only accepted with the
production project, a test key (`sk_test_`/`rk_test_`) only with another.
Local runs (neither variable set) keep defaulting to the dev project.

1. In the Stripe Dashboard (test mode for dev): Connect → get started as
   a platform, with the **Recipient** configuration (Hylite collects
   and pays out). Hosts' accounts are made by the API with Accounts v2
   (`POST /v2/core/accounts`, `src/payments/stripe.ts`): no Dashboard,
   `stripe_transfers` only, Hylite paying Stripe's fees and covering
   losses, so pick those when asked. Fill in the platform profile,
   branding, statement descriptor and support email: payers see Hylite
   on their card statement. Prefer a restricted key (`rk_...`) with
   PaymentIntents, Checkout Sessions, Charges, Refunds, Transfers,
   Accounts and Account Sessions.
2. Developers → Webhooks → two endpoints, both at
   `https://<api host>/v1/payments/stripe/webhook`:
   - **Your account** (platform events): `checkout.session.completed`,
     `checkout.session.async_payment_succeeded`,
     `checkout.session.async_payment_failed`, `checkout.session.expired`,
     `payment_intent.succeeded`, `payment_intent.processing`,
     `payment_intent.payment_failed`, `payment_intent.canceled`,
     `charge.refunded`,
     `charge.dispute.created` and `charge.dispute.closed`. Its signing
     secret is `STRIPE_PLATFORM_WEBHOOK_SECRET`.
   - **Connected accounts**: `account.updated` (and, while charges made
     before 0.47.0 can still be refunded or disputed, the same charge
     events). Its signing secret is `STRIPE_WEBHOOK_SECRET`.
   The API accepts an event signed with either. A host's readiness
   doesn't depend on `account.updated`: the payouts page asks Stripe (v2
   `configuration.recipient.capabilities.stripe_balance.stripe_transfers.status`)
   until it's `active`, and becoming ready sends anything already due.
3. Store them in Secret Manager and let `api-runtime` read them:

```sh
printf %s "<rk_test_... or sk_test_...>" | gcloud secrets create STRIPE_SECRET_KEY --project="$PROJECT" --data-file=-
printf %s "<whsec_... (platform)>" | gcloud secrets create STRIPE_PLATFORM_WEBHOOK_SECRET --project="$PROJECT" --data-file=-
printf %s "<whsec_... (connect)>" | gcloud secrets create STRIPE_WEBHOOK_SECRET --project="$PROJECT" --data-file=-
for s in STRIPE_SECRET_KEY STRIPE_PLATFORM_WEBHOOK_SECRET STRIPE_WEBHOOK_SECRET; do
  gcloud secrets add-iam-policy-binding "$s" --project="$PROJECT" \
    --member="serviceAccount:$RUNTIME_SA" --role=roles/secretmanager.secretAccessor
done
```

4. `deploy/service.yaml` reads all three as `secretKeyRef`s, so they must
   exist in a project before the API is deployed there (a missing secret
   fails the whole revision). `WEB_SITE_URL` is the return address. The
   fee defaults to 3%; set `PLATFORM_FEE_BPS` / `PLATFORM_FEE_FIXED_CENTS`
   there to change it (new payments only). `PAYOUT_HOLD_DAYS` (0 to 30)
   is how long after an event is marked finished its fees wait before
   going to the host: repository variable `API_PAYOUT_HOLD_DAYS_<ENV>`,
   default 3 (0 on dev makes testing payouts quicker).
5. The scheduled jobs (below). The deploy fills in `JOBS_AUDIENCE` (the
   service's own URL) and `JOBS_INVOKER`
   (`payments-scheduler@<project>.iam.gserviceaccount.com`).

Payouts: once an event is finished, its last day has passed (also its
last day when each fee was paid, so moving an event earlier doesn't pay
out sooner) and the hold after `finishedAt` (`PAYOUT_HOLD_DAYS`) is
over, each paid fee is transferred to the host (`source_transaction` = the charge, so it
waits for the funds). That runs when the event is set to finished, when a
late payment succeeds, when a host's account becomes ready and when its
earnings are read, and from the scheduled jobs below. Staff can also
press **Send what's due to hosts** on the website's `/staff` page
(`POST /v1/payments/release`). Refunds (`POST /v1/tournaments/:id/payments/:payerId/refund`)
return the fee only and reverse the transfer if it was sent; what can't
be reversed is the host's `owedCents` on `payoutAccounts/{team}`, taken
off the next transfer. An organizer's refund of a fee already paid out
to the host's bank (the reversal finds the host's balance short) is
refused; staff refund it instead and the host owes it. Setting up or
changing payouts (`/payouts/session`, `/payouts/link`) needs a sign-in in
the last 15 minutes (the ID token's `auth_time`).

### Scheduled payment jobs (Cloud Scheduler)

Two jobs call the API with a Google-signed ID token (OIDC) for a
dedicated service account; the API accepts only that account, with its
own URL as the audience (`src/payments/jobs.ts`). Without
`JOBS_AUDIENCE` and `JOBS_INVOKER` the routes don't exist.

- `POST /v1/jobs/payments/release`: sends hosts what's due (hourly).
- `POST /v1/jobs/payments/reconcile`: sends what's due, then checks every
  payment and transfer against Stripe and records problems in
  `paymentIssues/{charge}` (daily). Staff see them on `/staff`
  (**Check against Stripe** runs it on demand). Read only towards
  Stripe: it never moves money for a problem, staff fix what it finds.

```sh
API_URL="https://<api host>"
gcloud iam service-accounts create payments-scheduler --project="$PROJECT"   --display-name="Cloud Scheduler: payment jobs"
SCHED_SA="payments-scheduler@$PROJECT.iam.gserviceaccount.com"
gcloud scheduler jobs create http payments-release --project="$PROJECT" --location=us-central1   --schedule="0 * * * *" --http-method=POST --uri="$API_URL/v1/jobs/payments/release"   --oidc-service-account-email="$SCHED_SA" --oidc-token-audience="$API_URL"
gcloud scheduler jobs create http payments-reconcile --project="$PROJECT" --location=us-central1   --schedule="30 6 * * *" --time-zone="America/New_York" --http-method=POST   --uri="$API_URL/v1/jobs/payments/reconcile"   --oidc-service-account-email="$SCHED_SA" --oidc-token-audience="$API_URL"
```

The deploy sets `JOBS_AUDIENCE=$API_URL` and `JOBS_INVOKER=$SCHED_SA` on
the service. Add a log-based alert on `"payment problems found"` (warning) so
open problems reach someone.

Staff approve each host's first payout, and each event once its payouts
to the host pass $2,000, on `/staff`
(**Waiting for approval**); until then those fees stay held. Design,
invariants and threats: `docs/payments-security.md`.

### Hardening checklist (before live)

- A restricted key (`rk_live_...`): PaymentIntents and Checkout Sessions
  (write), Charges and Disputes (read), Refunds, Transfers and transfer
  reversals, Accounts v2, Account Sessions and Account Links. Only in
  Secret Manager; rotate it and both webhook secrets on a schedule.
- Webhook endpoints list only the events above, on the SDK's API
  version; turn on Stripe's alerts for failed deliveries.
- Radar: block on CVC or postal-code failure, require 3D Secure for
  risky or large payments, velocity rules per card, IP and email.
- Connected accounts: a payout delay of a few days; review first and
  large payouts by hand.
- Dashboard: statement descriptor ("STALL 10" today; change it to "HYLITE" in the Stripe Dashboard when the brand moves, then update this note) and support email; 2FA
  for every team member; limit who can refund there; dispute and
  bank-change emails on.
- Enforce App Check (`ENFORCE_APP_CHECK=true`) so only the real app and
  site can start payments.

Bank payments (ACH Direct Debit) are a payment method on Hylite's own
account (Settings → Payment methods); they clear in up to 4 business
days (`checkout.session.async_payment_succeeded` or `_failed`). The
payer pays Hylite's fee and Stripe's estimated card fee on top
(`onlineCharge`), one "Service and processing fees" line for every
payment method. Check card-network and state rules on passing fees to
payers before switching payments on in production.

`paymentLog` (the payment history) is never deleted by the API; keep it
out of any clean-up script. It holds no card or bank details, only who,
when, amounts and Stripe's ids.

Locally, put test-mode values in the gitignored `apps/api/.env` and
forward events with the Stripe CLI:
`stripe listen --forward-to localhost:8787/v1/payments/stripe/webhook --forward-connect-to localhost:8787/v1/payments/stripe/webhook`
(it prints one `whsec_...` for both; put it in `STRIPE_WEBHOOK_SECRET`). Use live
keys only on prod, and only once the legal pages cover payments.

## Video transcoding (later)

The same Dockerfile's `media` target adds ffmpeg (Debian's: libx264, AAC,
HEVC decoding) and `heif-convert`. When the transcoder exists, build and
push it next to the API image and create the job once:

```sh
docker build -f apps/api/Dockerfile --target media \
  -t "$REGION-docker.pkg.dev/$PROJECT/stall10/media:<commit>" .
gcloud run jobs create transcode --region="$REGION" \
  --image="$REGION-docker.pkg.dev/$PROJECT/stall10/media:<commit>" \
  --service-account="$RUNTIME_SA" --command=node --args=dist/transcode.js \
  --cpu=2 --memory=2Gi --task-timeout=30m --max-retries=1
```

The API would then start executions (`run.jobs.run` on the job for
`api-runtime`), and the deploy workflow gain a step to update the job's
image.

## Building and running the image locally

Needs Docker Desktop. From the repo root:

```sh
docker build -f apps/api/Dockerfile -t stall10-api .
docker run --rm -p 8080:8080 -e FIREBASE_PROJECT_ID=frisbee-app-brianrhonea-dev stall10-api
curl localhost:8080/health                       # {"ok":true}
curl -X POST localhost:8080/v1/teams -H 'content-type: application/json' -d '{}'
# 401 {"error":{"code":"unauthenticated",...}}
```

Without Google credentials in the container, `/ready` answers 503 and
Firestore calls fail; for real calls run the API with `pnpm dev:api`
instead (it uses your `gcloud auth application-default login`).
