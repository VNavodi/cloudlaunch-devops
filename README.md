# CloudLaunch — Automated DevOps CI/CD Pipeline

CloudLaunch is a hands-on DevOps project: a small React and Express application with an automated path from a Git commit to containers running on AWS EC2, including health checks and automatic rollback.

## Architecture

```mermaid
flowchart LR
    Dev[Git push to main] --> GHA[GitHub Actions<br/>test, build, smoke test]
    GHA -->|images tagged with commit SHA| ECR[(Amazon ECR)]
    Jenkins -->|checks main for new commits| GitHub[GitHub repository]
    Jenkins -->|SSM command| EC2
    ECR -->|pull| EC2
    subgraph EC2[EC2 instance, Docker Compose]
        Nginx[Frontend<br/>nginx :80] -->|/api, /health| API[Backend<br/>Express :3000]
    end
    User[Browser] --> Nginx
```

If a new release fails its health check, EC2 restores the release that was running before.

## Technology stack

- **Application:** React, Vite, Node.js, Express
- **Containers:** Docker multi-stage builds, Docker Compose
- **Continuous integration:** GitHub Actions
- **Continuous delivery:** Jenkins
- **Infrastructure:** Terraform; AWS VPC, EC2, ECR, IAM and Systems Manager (SSM)

## Repository layout

| Path | Contents |
|---|---|
| `app/backend/` | Express API |
| `app/frontend/` | React dashboard and nginx configuration |
| `app/docker-compose.yml` | Local stack, built from source |
| `app/docker-compose.prod.yml` | Production stack, using images from ECR |
| `terraform/` | AWS infrastructure |
| `scripts/` | Deployment and rollback scripts |
| `tests/` | Deployment script tests, using mocked commands |
| `jenkins/Dockerfile` | Jenkins image with the AWS CLI and Docker CLI |

## Run locally

With Docker Compose:

```bash
cd app
docker compose up --build
```

Open `http://localhost:5173`. The local admin password is `local-admin`; set `ADMIN_TOKEN` to change it.

Without Docker:

```bash
# Terminal 1: API on port 3000
cd app
npm ci
ADMIN_TOKEN=local-admin npm start

# Terminal 2: dashboard on port 5173
cd app/frontend
npm ci
npm run dev
```

| Endpoint | Purpose |
|---|---|
| `GET /health` | Health check |
| `GET /api/status` | Running release, uptime, memory and request counts |
| `GET`, `POST /api/services` | List or add monitored services |
| `PATCH`, `DELETE /api/services/:id` | Edit or remove a service |
| `GET /api/admin` | Check the admin password |

Services are stored in SQLite on a Docker volume, so they survive restarts and deployments. The backend requests each address every 30 seconds: 2xx and 3xx responses are healthy, the same but slower than 2 seconds is degraded, and anything else is down.

Reading is public. Changes need the header `Authorization: Bearer <admin password>`.

## Dashboard

- **Overview:** the running release, response time, request counts, memory and recent pipeline runs.
- **Services:** live health of each monitored address, with search and filters. Sign in to add, edit or delete.
- **Pipeline:** each delivery stage, GitHub Actions history, and infrastructure details. **Deploy** copies a release tag and opens the Jenkins build form; Jenkins still asks for a login. Set `VITE_JENKINS_URL` when building the frontend to change the Jenkins address.

Pipeline history comes from GitHub's public API, requested by the visitor's browser.

## Run the tests

```bash
(cd app && npm test)
bash tests/test-compose-release.sh
```

## Pipeline

1. **GitHub Actions** runs the API tests, builds both images, smoke tests the full stack, validates Terraform, and tests the deployment scripts.
2. On `main`, it pushes both images to ECR, tagged with the commit SHA. This step is off until AWS is configured.
3. **Jenkins** checks `main` every two minutes. For a new commit, it waits for the images to reach ECR and starts the deployment through SSM.
4. **EC2** pulls the images, starts them with Docker Compose, and checks the page and the API.

See [DEPLOYMENT.md](DEPLOYMENT.md) for setup, deployment and rollback.

## Security

- Containers use multi-stage builds, and the backend runs as a non-root user.
- Only port 80 is open. There is no SSH access; administration goes through SSM.
- EC2 pulls images using its IAM role, with no stored AWS keys.
- ECR tags are immutable, and images are scanned when pushed.
- The EC2 disk is encrypted and IMDSv2 is required.

## Current limitations

- Automatic deployment only happens while Jenkins is running; it catches up with the latest commit when it starts again.
- Rollback has been tested locally, but not yet on AWS.
- The application is served over HTTP, so the admin password is sent unencrypted; HTTPS needs a domain name.
- The service list, including its addresses, is visible to anyone who can open the site.
- The database is on the EC2 disk with no backup, so it is lost if the instance is replaced.
- CloudWatch monitoring and failure alerts are not implemented.
- A deployment replaces the running containers, so expect a short interruption.
