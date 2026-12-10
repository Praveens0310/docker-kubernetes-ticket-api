#!/usr/bin/env bash
# Deploy the Ticket API to a local Kubernetes cluster.
# Usage: ./scripts/deploy.sh [image-tag]   (default tag: ticket-api:local)
# Requirements: docker, kubectl, and a reachable cluster (kind/minikube).
# For kind: load the image first with `kind load docker-image ticket-api:local`.
set -euo pipefail

IMAGE="${1:-ticket-api:local}"
NAMESPACE="ticket-api"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

command -v docker >/dev/null 2>&1 || { echo "ERROR: docker is not installed." >&2; exit 1; }
command -v kubectl >/dev/null 2>&1 || { echo "ERROR: kubectl is not installed." >&2; exit 1; }
kubectl cluster-info >/dev/null 2>&1 || { echo "ERROR: no Kubernetes cluster reachable (kubectl cluster-info failed)." >&2; exit 1; }

echo "==> Building image $IMAGE"
docker build -t "$IMAGE" "$ROOT"

if kubectl config current-context | grep -q '^kind-'; then
  echo "==> kind cluster detected — loading image into the cluster"
  kind load docker-image "$IMAGE" || echo "WARN: 'kind load' failed; the Deployment uses imagePullPolicy IfNotPresent and may ImagePullBackOff."
fi

echo "==> Applying manifests"
kubectl apply -f "$ROOT/k8s/"

echo "==> Waiting for rollout"
kubectl rollout status deployment/ticket-api -n "$NAMESPACE" --timeout=180s

echo "==> Pods"
kubectl get pods -n "$NAMESPACE" -o wide

echo "==> Services"
kubectl get svc -n "$NAMESPACE"

echo
echo "Reach the API with:"
echo "  kubectl port-forward svc/ticket-api -n $NAMESPACE 8080:80"
echo "  curl http://localhost:8080/health"
echo "or via NodePort (if the cluster exposes node ports):"
echo "  curl http://<node-ip>:30080/health"
