# CloudLaunch — Automated DevOps CI/CD Pipeline

CloudLaunch is a hands-on DevOps project: a small React and Express application with an automated path from a Git commit to containers running on AWS EC2, including health checks and automatic rollback.

## Architecture

```mermaid
flowchart LR
    Dev[Git push to main] --> GHA[GitHub Actions<br/>test, build, smoke test]
    GHA -->|images tagged with commit SHA| ECR[(Amazon ECR)]
    GHA -->|trigger with SHA| Jenkins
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

Open `http://localhost:5173`.

Without Docker:

```bash
# Terminal 1: API on port 3000
cd app
npm ci
npm start

# Terminal 2: dashboard on port 5173
cd app/frontend
npm ci
npm run dev
```

The API exposes `GET /health`, `GET /api/services` and `POST /api/services`. Services are held in memory, so added services are lost when the backend restarts.

## Run the tests

```bash
(cd app && npm test)
bash tests/test-compose-release.sh
```

## Pipeline

1. **GitHub Actions** runs the API tests, builds both images, smoke tests the full stack, validates Terraform, and tests the deployment scripts.
2. On `main`, it pushes both images to ECR, tagged with the commit SHA, and triggers Jenkins. This step is off until AWS is configured.
3. **Jenkins** checks the images exist in ECR and starts the deployment through SSM.
4. **EC2** pulls the images, starts them with Docker Compose, and checks the page and the API.

See [DEPLOYMENT.md](DEPLOYMENT.md) for setup, deployment and rollback.

## Security

- Containers use multi-stage builds, and the backend runs as a non-root user.
- Only port 80 is open. There is no SSH access; administration goes through SSM.
- EC2 pulls images using its IAM role, with no stored AWS keys.
- ECR tags are immutable, and images are scanned when pushed.
- The EC2 disk is encrypted and IMDSv2 is required.

## Current limitations

- The pipeline has not yet been run end to end on AWS.
- The application is served over HTTP; HTTPS needs a domain name.
- CloudWatch monitoring and failure alerts are not implemented.
- A deployment replaces the running containers, so expect a short interruption.
