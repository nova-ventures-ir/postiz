# Nova deployment

Use dev for Nova changes. Main tracks upstream security releases. Review and
merge upstream changes into dev, preserving the Nova providers and migrations.
Never commit bot credentials, environment files or customer data.

Pull requests targeting dev build the application and run the Bale, platform
embedding, calendar and rotation suites. Pushes to dev publish an immutable
image, verify its mirror and update the GitOps digest when deployment is enabled.
Check the workflow and Argo deployment separately. Re-running the workflow on
dev is safe. An older commit cannot intentionally replace a newer dev revision.

Bale needs a dedicated bot with polling available. Configure BALE_TOKEN at the
API and worker, and BALE_BOT_NAME for the frontend at runtime. Test pairing
with a non-customer channel before publishing. Panel integration also needs
explicit trusted origins at build time and a private server-to-server credential.
