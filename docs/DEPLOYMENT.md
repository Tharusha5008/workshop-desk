# Deployment

Target: one Linux server (DigitalOcean Singapore, 2 vCPU, 4 GB to start), Docker, Cloudflare Tunnel.

1. Install Docker and the Cloudflare Tunnel connector on the server.
2. Copy `deploy/` to the server, copy `.env.example` to `.env`, set a long random `DB_PASSWORD`.
3. Build and start: `docker compose up -d --build`. The app listens on 127.0.0.1:8080 only.
4. Create each garage:
   ```bash
   docker compose exec -e VW_OWNER_PASSWORD='...' app dotnet Velkora.Workshop.Api.dll tenant-add \
     --slug greenauto --name "Green Auto Lanka" --hosts greenauto.velkora.lk --owner-user owner --owner-name "Owner"
   ```
5. Point `greenauto.velkora.lk` and `paintcorner.velkora.lk` at the tunnel.
6. Sign in as the owner, change the password, fill in Settings, add insurers and staff logins.

Connections: each garage's app holds at most 20 database connections at once (`TenantOptions.DefaultPoolSize`); when
all are busy a request waits for one instead of failing. The compose file sets Postgres `max_connections` to 200, which
covers 9 garages. Raise it, or lower the pool with `Maximum Pool Size` in the server connection string, before adding more.

Updating: back up every database, then `docker compose up -d --build`. The app migrates every garage
database at start up before taking requests. Roll back by restoring the backup and starting the previous image.

Not ready for go-live yet: backups, per garage database roles and owner two-step sign in (see SECURITY.md).
