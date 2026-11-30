# Hosted demo on a Linux server (ADR-022)

> **Current setup (30 Nov 2026):** evaluators use the **laptop + Cloudflare quick tunnel**
> (`.\scripts\demo.ps1 -Tunnel`, see the main README). These files are the ready path for when a free
> Linux server becomes available, for example Azure for Students through the GitHub Student Developer
> Pack. Two hosts were tried and rejected: Hugging Face Docker Spaces now need a paid plan, and
> Azure for Students did not accept the Sunway account.

One server runs the whole app in Docker, with HTTPS from Caddy:
- Ollama + Qwen2.5-1.5B;
- Django under gunicorn;
- the speech, vision and live-room services;
- the web app.

Postgres and Auth stay on the Supabase project, and only demo accounts use the hosted version.

## Files

| File | Purpose |
|---|---|
| `Dockerfile` | The `lotl` image, with models and the web export baked in |
| `start.sh` | Starts every part on 127.0.0.1; the relay on 8080 is the only entry |
| `compose.yaml` | `lotl` plus `caddy` (ports 80/443, automatic Let's Encrypt for `PUBLIC_HOST`) |
| `Caddyfile` | HTTPS reverse proxy to `lotl:8080`, WebSockets included |
| `env.template` | The names for `/opt/lotl/.env` on the server; you fill in the values there |
| `setup-vm.sh` | One-time setup on Ubuntu 24.04: Docker, a 4 GB swap file, `/opt/lotl` |
| `push.ps1` | Deploys committed code from the laptop with Windows' built-in `ssh`/`scp` |

## Steps

1. **Create the server.** Use an Ubuntu 24.04 server with at least 4 GB RAM, a public DNS name, SSH key login,
   and ports 22, 80 and 443 open in the provider's network rules.
2. **Run the setup script:** `ssh -i <key> <user>@<host> 'bash -s' < deploy/server/setup-vm.sh`.
3. **Write the environment file.** On the server, run `nano /opt/lotl/.env` and fill it in from
   `env.template`. Use a new `DJANGO_SECRET_KEY`.
4. **Allow the server to sign users in.** In Supabase, add `https://<PUBLIC_HOST>` to Auth → URL Configuration →
   Redirect URLs.
5. **Deploy:** `.\deploy\server\push.ps1 -Target <user>@<host> -Key <key>`. The first build takes 30–40 min.
6. **Keep Supabase awake.** In GitHub → Settings → Variables, set `PUBLIC_URL` = `https://<PUBLIC_HOST>`, so
   the weekly keep-alive ping can reach the server.
