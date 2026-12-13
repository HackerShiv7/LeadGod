# Deploy LeadGod on an Oracle Cloud Always Free VM

The app needs a Node server, a SQLite file and a background worker, so it runs on a VM, not on Cloudflare Pages. The marketing site and docs stay on Cloudflare Pages (https://leadsgod.pages.dev).

## 1. Create the VM (in your Oracle account)
1. Compute > Instances > Create instance. Image: Ubuntu 22.04 or 24.04. Shape: an Always Free one (Ampere A1 or VM.Standard.E2.1.Micro).
2. Add your SSH public key (or download the key Oracle generates and keep it private).
3. In the VCN security list, allow ingress TCP 22, 80 and 443 from 0.0.0.0/0.
4. Note the public IP.

## 2. Install Docker on the VM
```bash
ssh -i <your-key> ubuntu@<public-ip>
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker
# Ubuntu images also block ports in iptables:
sudo iptables -I INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT
sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save
```

## 3. Get the code and configure it
```bash
git clone https://github.com/HackerShiv7/LeadGod.git && cd LeadGod
cp .env.example .env
nano .env
```
Set in `.env` (keep these on the server only, never commit them):
- `ENCRYPTION_KEY` and `SESSION_SECRET`: long random values, e.g. `openssl rand -hex 32`
- `APP_URL`: `https://your-domain` (or `http://<public-ip>`)
- `SITE_ADDRESS`: your domain for automatic HTTPS, or `:80` for plain HTTP on the IP
- Optional: `EXA_API_KEY`, AI keys, mailbox OAuth/SMTP settings

## 4. Start
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
docker compose logs -f web worker
```
Open `APP_URL`. Data lives in the `leadpilot-data` volume; back it up with `docker run --rm -v leadgod_leadpilot-data:/data -v $PWD:/b alpine tar czf /b/data.tgz /data`.

## 5. Before opening it to the public
- Guest mode lets anyone start crawls. Limits are 5 per IP per hour and 120 per hour overall (`src/app/api/start/route.ts`); lower them if needed.
- Use HTTPS (a domain) before connecting any mailbox.
- Update: `docker compose -f docker-compose.yml -f docker-compose.prod.yml pull && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`.

## Notes
- The image is built by GitHub Actions (`.github/workflows/image.yml`, amd64 + arm64) and pulled from `ghcr.io/hackershiv7/leadgod`. Never build on a 1 GB VM: `next build` runs out of memory. After the first run, make the package public (GitHub > Packages > leadgod > Package settings) or `docker login ghcr.io` on the VM.
- A 4 GB swap file helps a 1 GB VM. Keep the worker on one VM at a time when moving between E2 and A1.
