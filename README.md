# docker-kubernetes-ticket-api

Containerise and deploy Praveen Saxena's **Node.js Ticket API**
([nodejs-ticket-api](https://github.com/Praveens0310/nodejs-ticket-api) —
Node.js + Express REST API for triaging customer support tickets, 23-test
suite, JSON-file store) with Docker and Kubernetes, plus a GitHub Actions
CI pipeline. Built as a hands-on DevOps gap-closing project: Docker and
Kubernetes were must-haves for the PB Pay DevOps Intern role.

## Architecture

```
                    ┌──────────────────────────────┐
                    │  GitHub Actions (ci.yml)     │
                    │  npm test → docker build →   │
                    │  /health check → kubeconform │
                    │  manifest validation         │
                    └──────────────┬───────────────┘
                                   │ push
                    ┌──────────────▼───────────────┐
                    │  Docker image ticket-api:*   │
                    │  multi-stage, non-root user  │
                    │  HEALTHCHECK GET /health     │
                    └──────────────┬───────────────┘
                                   │ deploy
              ┌────────────────────▼────────────────────┐
              │  Kubernetes namespace: ticket-api       │
              │                                         │
              │  Ingress (ticket-api.local, optional)   │
              │        │                                │
              │  Service ticket-api (ClusterIP :80)     │
              │  Service ticket-api-nodeport (:30080)   │
              │        │                                │
              │  Deployment ticket-api (2 replicas)     │
              │   ├─ livenessProbe  GET /health         │
              │   ├─ readinessProbe GET /health         │
              │   ├─ ConfigMap (PORT, NODE_ENV)         │
              │   ├─ Secret (API_KEY placeholder)       │
              │   └─ emptyDir volume at /app/data       │
              │                                         │
              │  HPA: 2–5 replicas, CPU 70%             │
              └─────────────────────────────────────────┘
```

## What each file does

| Path | Purpose |
| --- | --- |
| `Dockerfile` | Multi-stage build: `deps` stage runs `npm ci --omit=dev`; `runtime` stage copies only `node_modules`, `package.json`, `src/`, `data/`; runs as non-root `node` user; `HEALTHCHECK` hits `GET /health` (already shipped by the app — no app change was needed). |
| `.dockerignore` | Keeps `node_modules`, `.git`, `test/`, docs and CI files out of the image build context. |
| `docker-compose.yml` | Local dev: builds the image, maps `3000:3000`, bind-mounts `./data` so tickets survive container restarts. No database — the app's JSON-file store is kept as designed (see Limits). |
| `k8s/namespace.yaml` | `ticket-api` namespace. |
| `k8s/configmap.yaml` | `PORT=3000`, `NODE_ENV=production`. |
| `k8s/secret.yaml` | **Template only** — `API_KEY: CHANGE-ME-PLACEHOLDER`. Never a real credential; replace before real use. |
| `k8s/deployment.yaml` | 2 replicas, resource requests/limits (100m/128Mi → 500m/256Mi), liveness + readiness probes on `GET /health`, non-root `runAsUser: 1000`, `emptyDir` volume at `/app/data` so the JSON store stays writable. |
| `k8s/service.yaml` | ClusterIP Service `:80` → `:3000`. |
| `k8s/service-nodeport.yaml` | NodePort `:30080` for local clusters without a LoadBalancer. |
| `k8s/hpa.yaml` | 2–5 replicas at 70% average CPU utilisation. |
| `k8s/ingress.yaml` | Optional Ingress (`ticket-api.local`, class `nginx`) — needs an Ingress controller installed; not required. |
| `.github/workflows/ci.yml` | GitHub Actions: `npm ci` + `npm test` → `docker build` → run container and curl `/health` → kubeconform validation of `k8s/`. No Jenkins. |
| `scripts/deploy.sh` | Builds the image, loads it into a kind cluster if detected, applies manifests, waits for the rollout, prints how to reach the API. |

## Run locally

```bash
docker compose up --build
curl http://localhost:3000/health
# {"status":"ok","service":"nodejs-ticket-api","version":"1.0.0"}
curl http://localhost:3000/tickets/summary
docker compose down
```

## Deploy to Kubernetes (local cluster)

```bash
# kind example (needs docker + kind installed)
kind create cluster
./scripts/deploy.sh            # builds, loads image, applies manifests, waits
kubectl port-forward svc/ticket-api -n ticket-api 8080:80
curl http://localhost:8080/health
```

## Deploy to a registry (e.g. for AKS)

```bash
docker build -t <registry>/ticket-api:1.0 .
docker push <registry>/ticket-api:1.0
# then in k8s/deployment.yaml set image: <registry>/ticket-api:1.0
# and imagePullPolicy: Always, and re-apply.
```

## Troubleshooting runbook

| Symptom | Likely cause | Commands |
| --- | --- | --- |
| `ImagePullBackOff` | Image tag not in the cluster (kind) or registry unreachable | `kubectl describe pod -n ticket-api` — check the image name; for kind run `kind load docker-image ticket-api:local`, then `kubectl rollout restart deployment/ticket-api -n ticket-api` |
| `CrashLoopBackOff` | App failed to start (bad env, missing file) | `kubectl logs -n ticket-api deploy/ticket-api --previous` — the app prints `nodejs-ticket-api listening on http://localhost:<PORT>` on a healthy start |
| Readiness probe failing | App up but `/health` not answering (wrong port) | `kubectl describe pod -n ticket-api` — check probe path/port; `kubectl exec -n ticket-api deploy/ticket-api -- node -e "fetch('http://localhost:3000/health').then(r=>console.log(r.status))"` |
| Liveness probe failing repeatedly | App wedged or OOM-killed (limits too low) | `kubectl top pod -n ticket-api`; raise `resources.limits.memory` in `k8s/deployment.yaml` if memory is at the limit |
| Tickets disappear after a pod restart | Expected: the JSON store lives on an `emptyDir` volume | This is a known limit (see below). For persistence use a PersistentVolumeClaim mounted at `/app/data` |

## Verified evidence

> Status at repo creation — see the last section for what is still unverified.

| Check | Command | Outcome |
| --- | --- | --- |
| All YAML parses | `python3 -c "yaml.safe_load_all(...)"` over `k8s/*.yaml`, `docker-compose.yml`, `.github/workflows/ci.yml` | OK — 10 files, no errors |
| K8s manifests schema-valid | `kubeconform -kubernetes-version 1.31.0 -strict -summary k8s/` | **8 resources in 8 files — Valid: 8, Invalid: 0, Errors: 0** |
| Deploy script syntax | `bash -n scripts/deploy.sh` | OK |
| kubectl available | `kubectl version --client` | `v1.31.0` |
| App already ships `/health` | Read-only inspection of `src/app.js` in `nodejs-ticket-api` | `GET /health` returns `{"status":"ok","service":"nodejs-ticket-api","version":"1.0.0"}` — no app change needed for probes/healthcheck |
| `npm test` (23 tests) | `npm test` (Node 20, node:test) | **23/23 passing locally, 536 ms, 0 fail** — `data/tickets.json` unchanged by the run |
| Repo pushed | `gh repo create Praveens0310/docker-kubernetes-ticket-api --public` + push, commit `0c07d96` | Live at https://github.com/Praveens0310/docker-kubernetes-ticket-api — 24 files on `main` (Dockerfile, Compose, 8 K8s manifests, deploy script, README, app code) |

### NOT yet verified

- `docker build` of the image, container run + `/health` curl, `docker compose up` — **cannot run in this sandbox**: the Docker daemon starts, but every container process fails with `runc create failed: unable to join session keyring: operation not permitted` (kernel-level restriction, even with `--privileged`). The image build and container run are covered by the CI workflow instead, once it is live (see below).
- `kubectl apply` against a live cluster (no kind/minikube in this sandbox — the manifests were validated offline only, with kubeconform).
- A green GitHub Actions run — **blocked**: the CI workflow file (`.github/workflows/ci.yml`) is not on GitHub yet. The `gh` token lacks the `workflow` scope, and GitHub refuses OAuth App tokens without it from creating workflow files. Fix: run `gh auth refresh -s workflow` (interactive browser OAuth), then `git add .github/workflows/ci.yml && git commit -m "Add CI workflow" && git push`. Until that run goes green, CI is unverified — do not claim a green CI run.
- Any deployment on Azure/AKS.

**History:** while preparing this repo, cloning the source `nodejs-ticket-api`
repository tripped an execution-risk check and the build paused before
running, building, testing or copying the app code. Praveen then explicitly
approved processing his own code ("clone it, build it, push it"), the app
code was copied in with attribution, `npm test` passed 23/23, the Dockerfile
was fixed (added `RUN chown -R node:node /app` before `USER node`, otherwise
POST /tickets fails with EACCES), the CI step was switched from
`kubectl apply --dry-run=client` to kubeconform (the dry-run fails without a
live API server), and the repo was pushed.

## Honest limits

- **No Azure/AKS hands-on.** PB Pay deploys to Azure Kubernetes Service;
  these manifests are standard Kubernetes and AKS-compatible, but nothing
  here was run on AKS (or any cloud). Do not claim AKS experience.
- **No Jenkins.** CI is GitHub Actions only. Jenkins was listed as
  good-to-have for the role and is not evidenced here.
- **Single-node local cluster only** when run locally (kind/minikube).
  Nothing was run on a multi-node or production cluster.
- **JSON-file store, not a database.** Tickets persist to
  `data/tickets.json`, rewritten on every write; concurrent writes can lose
  data. In Kubernetes the store lives on an `emptyDir` volume, so tickets
  do not survive pod deletion. A Postgres swap would need a code change in
  `src/store.js` and is deliberately not faked.
- **No auth.** The API has no authentication, authorisation or rate
  limiting — local demo only, same as the original project.
- **Synthetic seed data.** The 12 seed tickets are invented, not real
  customer tickets.

## Attribution

Application code is Praveen Saxena's
[nodejs-ticket-api](https://github.com/Praveens0310/nodejs-ticket-api)
(Node.js + Express ticket-triage REST API, 23 tests). This repo adds the
Dockerfile, Compose file, Kubernetes manifests, CI workflow, deploy script
and this README around it.
