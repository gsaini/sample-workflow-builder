# ---------------------------------------------------------------------------
# Raccourcis Lab 5 : Minikube, déploiement, Jenkins et démos.
# HUB = compte Docker Hub utilisé par le pipeline (surchargable : make HUB=... ).
# ---------------------------------------------------------------------------
SHELL := /bin/bash
HUB ?= achrafkaou1

COMPOSE_CI := docker compose -f ci/docker-compose.yml

.DEFAULT_GOAL := status

.PHONY: minikube-up k8s-apply ci-up kubeconfig demo-scale demo-rollout demo-heal status

minikube-up: ## Démarre Minikube + metrics-server
	minikube start --driver=docker --cpus=4 --memory=6g --embed-certs
	minikube addons enable metrics-server

k8s-apply: ## Applique le namespace, le secret, Postgres, backend et frontend
	kubectl apply -f k8s/namespace.yaml
	kubectl apply -f k8s/secret.example.yaml
	kubectl apply -f k8s/postgres.yaml
	kubectl -n app rollout status statefulset/postgres --timeout=180s
	kubectl apply -f k8s/backend.yaml -f k8s/frontend.yaml
	kubectl -n app rollout status deployment/backend --timeout=180s
	kubectl -n app rollout status deployment/frontend --timeout=180s

ci-up: ## Démarre Jenkins sur http://localhost:8081
	$(COMPOSE_CI) up -d --build
	@echo "Jenkins : http://localhost:8081"

kubeconfig: ## Génère kubeconfig.jenkins avec l'IP Minikube
	@IP=$$(minikube ip); \
	kubectl config view --flatten --minify --context minikube \
	  | sed "s#server: .*#server: https://$$IP:8443#" > kubeconfig.jenkins; \
	echo "kubeconfig.jenkins généré (server https://$$IP:8443)."

demo-scale: ## Scale backend 2 -> 4 -> 2 avec affichage des pods
	@echo "== Avant =="
	kubectl -n app get pods -l app=backend -o wide
	kubectl -n app scale deployment/backend --replicas=4
	kubectl -n app rollout status deployment/backend --timeout=120s
	@echo "== Pendant (4 replicas) =="
	kubectl -n app get pods -l app=backend -o wide
	kubectl -n app scale deployment/backend --replicas=2
	kubectl -n app rollout status deployment/backend --timeout=120s
	@echo "== Après (2 replicas) =="
	kubectl -n app get pods -l app=backend -o wide

demo-rollout: ## Rolling update puis rollback du backend
	@echo "== Avant =="
	kubectl -n app get pods -l app=backend -o wide
	kubectl -n app rollout restart deployment/backend
	kubectl -n app rollout status deployment/backend --timeout=120s
	@echo "== Après rolling update =="
	kubectl -n app get pods -l app=backend -o wide
	kubectl -n app rollout undo deployment/backend
	kubectl -n app rollout status deployment/backend --timeout=120s
	@echo "== Après rollback =="
	kubectl -n app get pods -l app=backend -o wide

demo-heal: ## Supprime un pod backend et affiche sa recréation
	@echo "== Avant =="
	kubectl -n app get pods -l app=backend -o wide
	@POD=$$(kubectl -n app get pods -l app=backend -o jsonpath='{.items[0].metadata.name}'); \
	echo "Suppression de $$POD"; \
	kubectl -n app delete pod "$$POD"; \
	sleep 5; \
	kubectl -n app wait --for=condition=Ready pod -l app=backend --timeout=120s; \
	echo "== Après =="; \
	kubectl -n app get pods -l app=backend -o wide

status: ## Affiche les pods, services, PVC et l'URL du frontend
	kubectl -n app get pods,svc,pvc
	@echo "URL du frontend :"
	minikube service frontend -n app --url
