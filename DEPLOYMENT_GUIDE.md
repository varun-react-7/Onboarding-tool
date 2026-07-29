# Syntrix - Remote Server Deployment Guide

This guide provides step-by-step instructions for deploying your Docker application to a remote server via SSH/SCP using pre-built **GitHub Container Registry (GHCR)** images and your consolidated `.env` configuration.

---

## 📂 Required Deployment Files

You only need to transfer a few configuration files to the server. You do **not** need to copy the entire source code (`client/` and `server/` directories).

Copy the following files and directories from your local workspace:
1. `.env` (your consolidated environment variables)
2. `docker-compose.prod.yml`
3. `loki-config.yaml`
4. `promtail-config.yml`
5. `sql/` (directory containing `database_schema.sql` to initialize database)
6. `grafana/` (directory containing dashboard and datasource provisioning files)

---

## 🚀 Step 1: Copy Files to Remote Server (via SCP)

Run the following commands from your **local terminal** (inside the root `syntrix` folder). 

Replace `user`, `your-server-ip`, and `/path/to/deploy` with your actual server username, server IP/hostname, and remote deployment directory:

```bash
# Create the deployment directory on the remote server
ssh varun@185.197.195.174 "mkdir -p /path/to/deploy/sql /path/to/deploy/grafana"

# Copy the configuration files
scp docker-compose.prod.yml .env loki-config.yaml promtail-config.yml varun@185.197.195.174:/path/to/deploy/

# Copy the SQL initialization scripts
scp -r sql/* varun@185.197.195.174:/path/to/deploy/sql/

# Copy the Grafana dashboards configuration
scp -r grafana/* varun@185.197.195.174:/path/to/deploy/grafana/
```

---

## 🔑 Step 2: Log In to the Server and Authenticate with GHCR

SSH into your remote server:
```bash 
ssh varun@185.197.195.174
```

Navigate to your deployment directory:
```bash
cd /home/varun/syntrix
```

Authenticate your server's Docker client with the GitHub Container Registry (GHCR) so it has access to pull private images:
```bash
echo "YOUR_GITHUB_PERSONAL_ACCESS_TOKEN" | docker login ghcr.io -u YOUR_GITHUB_USERNAME --password-stdin
```
> **Note**: Your GitHub Personal Access Token (PAT) must have at least the `read:packages` scope enabled.

---

## ⚡ Step 3: Run the Application

Pull the latest pre-built images from GHCR and start the services:

```bash
# Pull the latest images
docker compose -f docker-compose.prod.yml pull

# Run the services in detached (background) mode
docker compose -f docker-compose.prod.yml up -d
```

---

## 🔍 Step 4: Verification & Troubleshooting

To check that all containers are running successfully:
```bash
docker compose -f docker-compose.prod.yml ps
```

To view the server/backend logs:
```bash
docker compose -f docker-compose.prod.yml logs server -f
```

To wipe the database and start fresh (this deletes persistent volumes):
```bash
docker compose -f docker-compose.prod.yml down -v
```
