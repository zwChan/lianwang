# Runbook

What an engineer does by hand to run an installation.

Nothing is deployed from the public code repository. Each installation has a small private
repository of its own that holds two jobs, copied from [`infra/deploy/`](../infra/deploy), and
their settings: `release.yml` (started by hand), `backup.yml` (nightly) and, if wanted, `weekly.yml` (the weekly email). This keeps an
organisation's settings and secrets away from the shared code.

## First-time setup

1. **Domain.** Any DNS provider works. Add, once:
   - the records Google shows when the first address is mapped (`infra/map-domain.sh example.org`)
   - `CNAME *  ghs.googlehosted.com` so every chapter subdomain reaches Google
   - the sender records your email provider gives you
2. **Database.** One Neon project in the region nearest your members. In it, run `npm run db:migrate` with `DATABASE_ADMIN_URL` set to the owner connection string.
   It creates the `app_user` role with a default password; change it at once:
   `alter role app_user password '...'`. The app's `DATABASE_URL` uses `app_user` and the pooled host.
3. **Google Cloud.** One project. Enable Cloud Run, Artifact Registry and Secret Manager.
   Choose a region near your members and a name for the service (`lianwang` below). Create: an Artifact Registry repository of that name in that region; two buckets (uploads, backups;
   set a 30-day delete rule on the backups bucket); one Cloud Run service of that name, with max instances 2 and these settings from Secret Manager or plain variables:
   `DATABASE_URL`, `SESSION_SECRET`, `BASE_URL_SCHEME=https`, `COOKIE_DOMAIN=.example.org` (the domain every site shares: it is what makes one sign-in cover all of them; the platform console warns when a site is outside it),
   `EMAIL_DRIVER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`, `STORAGE_DRIVER=gcs`, `GCS_BUCKET`.
   Give the service's identity access to the uploads bucket.
4. **Your deployment repository.** Create a private repository and copy `infra/deploy/release.yml`
   and `infra/deploy/backup.yml` into its `.github/workflows/`. Set up workload identity federation
   for the deploy service account, allowing that repository. Its variables:
   `GCP_PROJECT`, `GCP_REGION`, `GCP_SERVICE` (when it is not `lianwang`), `GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`, `BACKUP_BUCKET`, `PRODUCTION_SITES`
   (space-separated site URLs for the smoke test). Secret: `PRODUCTION_DATABASE_ADMIN_URL`. To release, open its Actions tab, choose `release`, and run it; it takes the version to release
   (default `main`).
5. **Addresses.** `REGION=<region> infra/map-domain.sh <address>` for each of: `example.org`, `www.example.org`, `bay.example.org`,
   `global.example.org`, `med.example.org`.
6. **Keep awake.** One Cloud Scheduler job requesting `/api/health` every 5 minutes. It does not touch the database.
7. **First data.** Two ways to start:
   - **From your own snapshot.** If you prepared your sites in another database, restore that dump
     here, run `npm run db:migrate`, and copy its uploaded files into the uploads bucket at the same paths.
   - **Empty.** After `npm run db:migrate`, create the network home and the first platform admin by hand.
     Everything else is done from the platform console at `/platform`:

     ```sql
     with site as (
       insert into chapters (slug, name, kind, template, settings)
       values ('global', '<your network name>', 'network', 'standard', '{}') returning id
     ), host as (
       insert into chapter_hosts (host, chapter_id, is_primary) select 'global.example.org', id, true from site
     ), space as (
       insert into spaces (chapter_id, slug, name, kind, with_title, max_audience, default_audience, admins_only)
       select id, 'announcements', 'Announcements', 'posts', true, 'network', 'network', true from site
     ), admin as (
       insert into persons (email, name) values ('<your email>', '<your name>') returning id
     )
     insert into platform_admins (person_id) select id from admin;
     ```

   `db/seed.ts` is for development only. It loads a made-up university.

## The weekly email

Copy `infra/deploy/weekly.yml` into the deployment repository to allow it; without that job no weekly
email is ever sent. It calls `/api/weekly` on the first address in `PRODUCTION_SITES` once a week, and the
installation emails the members of each chapter whose admin switched the weekly email on and which has
something new. Each member is one email, so count them against your email plan first: Resend's free
plan sends 100 emails a day and 3,000 a month, and a chapter larger than what is left of the day's
allowance fails part-way.

## Running it privately

The platform has no private mode: a chapter's pages are open to anyone, and its community needs
sign-in. An organisation that wants everything closed runs its installation where only its
people can reach it, on a private network or behind the access gateway its cloud offers. Nothing
in the app changes. Keep three things in mind:

1. Invitation and sign-in emails carry links to the site, so people must be on that network to open them.
2. A person's own AI agent connects from wherever the agent runs. An assistant running outside
   the network cannot reach the site.
3. "Public" on an event or a page then means everyone on the network.

## Add a chapter

1. Whoever decides for your organisation agrees.
2. A platform admin creates it at `global.example.org/platform`. The person named as its first admin gets an invitation email.
3. `REGION=<region> infra/map-domain.sh <slug>.example.org`, and add the URL to `PRODUCTION_SITES`.

## Go back to the previous version

The release job does this by itself when its check of the sites fails. By hand:

```
gcloud run revisions list --service lianwang --region <region>
gcloud run services update-traffic lianwang --region <region> --to-revisions <revision>=100
```

## Restore the database

Exports are in the backups bucket: `nightly/<date>.sql.gz` and `pre-release/<commit>.sql.gz`.
Restore into a new Neon branch first, check it, then point the app at it:

```
gcloud storage cp gs://<bucket>/nightly/<date>.sql.gz - | gunzip | psql "<owner connection string of the new branch>"
```

Rehearse this once before launch, while the database holds no real members.

## Watch the free database allowance

Neon stops the database for the rest of the month if a project uses up 100 compute-hours or
5 GB of transfer. Check usage in the Neon console weekly. If it passes half by mid-month,
switch that project to the pay-as-you-go plan.

## A chapter leaves

A chapter admin downloads the export at `/admin` (the site, the community and the members; pictures are listed by address and stay in storage). On written
request, delete the chapter row; every row it owns is removed with it (its uploaded files stay in storage until removed by hand, and people keep their accounts):
`delete from chapters where slug = '<slug>'`.
