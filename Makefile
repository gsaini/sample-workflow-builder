# ---------------------------------------------------------------------------
# Raccourcis DevSecOps. Toutes les cibles sont idempotentes autant que possible.
# HUB = compte Docker Hub utilisé par le pipeline (surchargable : make HUB=... ).
# ---------------------------------------------------------------------------
SHELL := /bin/bash
HUB ?= achraf-kaou

COMPOSE_CI       := docker compose -f ci/docker-compose.yml
MONITORING_NS    := monitoring
MONITORING_NAME  := mon

.DEFAULT_GOAL := help

.PHONY: help prereqs minikube-up images ci-up k8s-apply monitoring-up kubeconfig hosts down

help: ## Affiche cette aide
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

prereqs: ## Vérifie Docker, kubectl, minikube, helm, git, make (idempotent)
	bash scripts/00-prereqs.sh

minikube-up: ## Démarre Minikube (docker, 4 CPU/6 Go) + addons ingress et metrics-server
	minikube start --driver=docker --cpus=4 --memory=6g --embed-certs
	minikube addons enable ingress
	minikube addons enable metrics-server

images: ## Construit backend/frontend dans le Docker de Minikube (secours sans Docker Hub)
	eval "$$(minikube -p minikube docker-env)" && \
	docker build -t $(HUB)/backend:latest backend && \
	docker build -t $(HUB)/frontend:latest frontend

ci-up: ## Démarre Jenkins (réseaux cinet + minikube)
	$(COMPOSE_CI) up -d --build
	@echo "Jenkins : http://localhost:8081 (mot de passe initial : docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword)"

k8s-apply: ## Applique les manifests Kubernetes dans le bon ordre
	kubectl apply -f k8s/namespace.yaml
	kubectl apply -f k8s/secret.example.yaml
	kubectl apply -f k8s/postgres.yaml
	kubectl -n app rollout status statefulset/postgres --timeout=180s
	kubectl apply -f k8s/backend.yaml -f k8s/frontend.yaml -f k8s/ingress.yaml
	kubectl -n app rollout status deployment/backend --timeout=180s
	kubectl -n app rollout status deployment/frontend --timeout=180s

monitoring-up: ## Installe kube-prometheus-stack (release mon) + ServiceMonitor/règles
	helm repo add prometheus-community https://prometheus-community.github.io/helm-charts 2>/dev/null || true
	helm repo update
	helm upgrade --install $(MONITORING_NAME) prometheus-community/kube-prometheus-stack \
		--namespace $(MONITORING_NS) --create-namespace -f monitoring/values.yaml
	kubectl apply -f monitoring/servicemonitor-backend.yaml -f monitoring/prometheusrule.yaml
	@echo "Grafana : kubectl -n $(MONITORING_NS) port-forward svc/$(MONITORING_NAME)-grafana 3000:80"

kubeconfig: ## Génère kubeconfig.jenkins avec l'IP Minikube (fichier ignoré par git)
	@IP=$$(minikube ip); \
	kubectl config view --flatten --minify --context minikube \
	  | sed "s#server: .*#server: https://$$IP:8443#" > kubeconfig.jenkins; \
	echo "kubeconfig.jenkins généré (server https://$$IP:8443)."; \
	echo "Créer dans Jenkins un credential de type 'Secret file' nommé 'kubeconfig'."

hosts: ## Ajoute app.test à /etc/hosts (sudo -n si possible, sinon affiche la commande)
	@IP=$$(minikube ip); \
	if sudo -n true 2>/dev/null; then \
	  grep -q 'app.test' /etc/hosts || echo "$$IP app.test" | sudo -n tee -a /etc/hosts >/dev/null; \
	  echo "app.test -> $$IP (dans /etc/hosts)"; \
	else \
	  echo "Ajouter manuellement : echo '$$IP app.test' | sudo tee -a /etc/hosts"; \
	fi

down: ## Arrête CI et Minikube (ne supprime ni volume, ni cluster, ni image)
	-$(COMPOSE_CI) down
	minikube stop
