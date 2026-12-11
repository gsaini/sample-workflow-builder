# Plan de test — Pipeline DevSecOps 3-tiers

> Projet Master 1 OSSE. Application : **sample-workflow-builder**
> (React/Vite + Node/Express + PostgreSQL), déployée sur **Minikube**.
> Ce document est le livrable principal : il décrit l'architecture, l'ordre
> d'exécution, les tests (avec cases à cocher), le dépannage et les actions
> manuelles.

> **Important — état de vérification.** Conformément à la consigne, aucun
> service n'a été démarré et aucun test d'exécution n'a été lancé pendant la
> génération. Seules des vérifications **statiques** ont été faites :
> `python3` + `yaml.safe_load_all` sur tous les YAML, `docker compose config -q`
> (dev et CI), `bash -n` sur les scripts, `node --check` sur le backend.
> Les cases ci-dessous sont donc à cocher le jour de la démonstration.

---

## 1. Architecture et prérequis

### 1.1 Architecture

```
                         ┌──────────────────────────────┐
   navigateur  ────────▶ │ Ingress NGINX (app.test)    │
                         └──────────────┬───────────────┘
                                        │ /
                         ┌──────────────▼───────────────┐
                         │ Service frontend:80          │
                         │ Deployment frontend x2       │
                         │ nginx non-root :8080         │
                         │  - SPA fallback              │
                         │  - proxy /api ───────────────┼──┐
                         └──────────────────────────────┘  │
                                        ┌──────────────────▼───────────────┐
                                        │ Service backend:3001             │
                                        │ Deployment backend x2            │
                                        │ initContainer: node migrate.js   │
                                        │ /healthz  /metrics (prom-client)  │
                                        └──────────────┬───────────────────┘
                                                       │ postgres:5432
                                        ┌──────────────▼───────────────────┐
                                        │ Service postgres                 │
                                        │ StatefulSet + PVC 1Gi            │
                                        └──────────────────────────────────┘

   Chaîne CI/CD (machine hôte) :
   Jenkins (conteneur, :8081) ── Gitleaks ─ Tests ─ Hadolint ─ Build
     ─ Trivy ─ [Sonar optionnel] ─ Push Docker Hub (main) ─ Deploy kubectl (main)
   Monitoring : kube-prometheus-stack (release "mon", ns "monitoring")
     ─ Prometheus + Alertmanager + Grafana + Node Exporter
```

### 1.2 Composants et ports

| Composant | Port local | Détails |
|---|---|---|
| Frontend (dev Compose) | `8080` | nginx non-root, proxy `/api` → `backend:3001` |
| Backend | `3001` | Express 5, `/healthz`, `/metrics` |
| PostgreSQL | `5432` | image `postgres:15`, volume `pgdata` |
| Jenkins | `8081` → 8080 | `container_name: jenkins`, user root, socket Docker |
| SonarQube (option) | `9000` | `sonarqube:community` + `postgres:15` |
| Prometheus/Grafana | port-forward | Grafana `svc/mon-grafana` |

### 1.3 Checklist prérequis

| # | Prérequis | Vérification | Attendu | Fait |
|---|---|---|---|---|
| P1 | Docker ≥ 24 | `docker --version` | version affichée | [ ] |
| P2 | Compose v2 | `docker compose version` | version affichée | [ ] |
| P3 | kubectl | `kubectl version --client` | version affichée | [ ] |
| P4 | Minikube | `minikube version` | version affichée | [ ] |
| P5 | Helm | `helm version` | version affichée | [ ] |
| P6 | git / make | `git --version && make --version` | versions affichées | [ ] |
| P7 | Démon Docker actif | `docker info` | pas d'erreur | [ ] |
| P8 | Utilisateur dans le groupe docker | `id -nG \| grep docker` | `docker` présent | [ ] |
| P9 | `vm.max_map_count` (Sonar) | `sysctl vm.max_map_count` | `262144` | [ ] |
| P10 | Outils de scan | — | conteneurs, **rien à installer** | [ ] |

Commande unique : `make prereqs` (script `scripts/00-prereqs.sh`, idempotent).
S'il manque un paquet : `sudo pacman -S --needed <paquet>` (voir §6).

> Note : les outils **Gitleaks, Hadolint, Trivy, sonar-scanner** ne sont jamais
> installés sur l'hôte ; ils tournent en conteneurs depuis Jenkins.

---

## 2. Ordre d'exécution pas à pas

> Exécuter dans cet ordre. `make` est la source de vérité ; les commandes
> équivalentes sont données pour comprendre.

### Étape 2.1 — Prérequis

```bash
make prereqs
# équivalent : bash scripts/00-prereqs.sh
```
**Attendu :** « Tous les prérequis obligatoires sont satisfaits. » (exit 0).

### Étape 2.2 — Cluster Minikube

```bash
make minikube-up
# minikube start --driver=docker --cpus=4 --memory=6g --embed-certs
# minikube addons enable ingress
# minikube addons enable metrics-server
```
**Attendu :** `Done! kubectl is now configured to use "minikube"` et les deux
addons `enabled`. Le réseau Docker `minikube` existe :
`docker network ls | grep minikube`.

### Étape 2.3 — Résolution de app.test

```bash
make hosts
# ou : echo "$(minikube ip) app.test" | sudo tee -a /etc/hosts
```
**Attendu :** `getent hosts app.test` renvoie l'IP Minikube.

### Étape 2.4 — Images applicatives

Deux options.

**A. recommandée — via le pipeline Jenkins** (pousse sur Docker Hub) :

```bash
# Modifier HUB dans Jenkinsfile (environment) si besoin, puis :
make ci-up            # Jenkins sur http://localhost:8081
# configurer Jenkins (voir §6), lancer le job sur main
```
**Attendu :** deux images `<HUB>/backend:<sha7>` et `<HUB>/frontend:<sha7>`
visibles sur Docker Hub.

**B. secours locale (sans Docker Hub)** — pour tester K8s sans pipeline :

```bash
eval "$(minikube docker-env)"
docker build -t achraf-kaou/backend:latest backend
docker build -t achraf-kaou/frontend:latest frontend
# puis forcer imagePullPolicy déjà à IfNotPresent : les images locales sont utilisées
```
**Attendu :** `docker images | grep achraf-kaou` montre les deux images.

### Étape 2.5 — Déploiement Kubernetes

```bash
make k8s-apply
```
**Attendu, dans l'ordre :** namespace `app` créé, secret d'exemple appliqué,
StatefulSet postgres prêt, puis backend et frontend déployés avec rollout
`successfully rolled out`.

Vérification rapide :

```bash
kubectl -n app get pods,svc,ingress,pvc
```
**Attendu :** 5 pods `Running` (2 backend, 2 frontend, 1 postgres), PVC `Bound`,
Ingress `app` avec `app.test`.

### Étape 2.6 — Monitoring

```bash
make monitoring-up
# helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
# helm upgrade --install mon prometheus-community/kube-prometheus-stack \
#   -n monitoring --create-namespace -f monitoring/values.yaml
# kubectl apply -f monitoring/servicemonitor-backend.yaml monitoring/prometheusrule.yaml
```
**Attendu :** `helm -n monitoring list` affiche `mon`, pods Prometheus,
Alertmanager, Grafana, Node Exporter `Running`.

### Étape 2.7 — Kubeconfig pour Jenkins

```bash
make kubeconfig
# kubectl config view --flatten --minify --context minikube \
#   | sed "s#server: .*#server: https://$(minikube ip):8443#" > kubeconfig.jenkins
```
**Attendu :** fichier `kubeconfig.jenkins` (ignoré par git), `server:` pointe
vers `https://<ip-minikube>:8443` (jamais `127.0.0.1`).

Créer ensuite dans Jenkins un credential **Secret file** nommé `kubeconfig`
contenant ce fichier (voir §6).

### Étape 2.8 — Accès à l'application

```bash
curl -I http://app.test/
curl -s http://app.test/api/workflows
```
**Attendu :** `200 OK` + HTML React ; puis un JSON (liste, éventuellement `[]`).

---

## 3. Plan de test par outil

Légende : chaque test a un **ID**, un objectif, une commande, un résultat
attendu et une case à cocher.

### 3.1 Docker / Docker Compose / Nginx

| ID | Objectif | Commande | Résultat attendu | Fait |
|---|---|---|---|---|
| D1 | Build backend | `docker build -t wf-backend:test backend` | build réussi, utilisateur `node` | [ ] |
| D2 | Build frontend | `docker build -t wf-frontend:test frontend` | build Vite + image nginx-unprivileged | [ ] |
| D3 | Validation Compose | `docker compose config -q` | aucune sortie, exit 0 | [ ] |
| D4 | Démarrage dev | `docker compose up -d --build` | `migrate` terminé, 3 services up | [ ] |
| D5 | Santé des services | `docker compose ps` | postgres/backend/frontend `healthy` | [ ] |
| D6 | Migration auto | `docker compose logs migrate` | `Migrations applied successfully!` | [ ] |
| D7 | Frontend | `curl -f http://localhost:8080/` | HTTP 200, HTML React | [ ] |
| D8 | Fallback SPA | `curl -I http://localhost:8080/workflows` | HTTP 200, `text/html` | [ ] |
| D9 | Proxy `/api` | `curl -f http://localhost:8080/api/workflows` | HTTP 200, JSON | [ ] |
| D10 | Backend direct | `curl -f http://localhost:3001/healthz` | `{"status":"ok"}` | [ ] |
| D11 | Métriques | `curl -s http://localhost:3001/metrics \| grep -E 'http_request_duration_seconds\|process_cpu'` | séries exposées | [ ] |
| D12 | Non-root backend | `docker run --rm --entrypoint id wf-backend:test` | `uid=1000(node)` | [ ] |
| D13 | Non-root frontend | `docker run --rm --entrypoint id wf-frontend:test` | `uid=101(nginx)` | [ ] |

Nettoyage : `docker compose down` (on ne supprime pas les volumes créés par
l'utilisateur sans son accord ; ne jamais faire `docker system prune`).

### 3.2 Minikube / Kubernetes

| ID | Objectif | Commande | Résultat attendu | Fait |
|---|---|---|---|---|
| K1 | Namespace | `kubectl get ns app` | `Active` | [ ] |
| K2 | Pods prêts | `kubectl -n app get pods` | 5 pods `1/1 Running` | [ ] |
| K3 | PVC base | `kubectl -n app get pvc` | `data-postgres-0` `Bound` | [ ] |
| K4 | Migration initContainer | `kubectl -n app logs deploy/backend -c migrate` | `Migrations applied successfully!` | [ ] |
| K5 | Endpoints | `kubectl -n app get endpoints` | backend/frontend/postgres non vides | [ ] |
| K6 | Ingress | `kubectl -n app get ingress app` | host `app.test`, classe `nginx` | [ ] |
| K7 | Accès Ingress | `curl -H 'Host: app.test' http://$(minikube ip)/` | HTTP 200 HTML | [ ] |
| K8 | Probes configurées | `kubectl -n app describe pod -l app=backend \| grep -i probe` | readiness + liveness `/healthz` | [ ] |
| K9 | Non-root pods | `kubectl -n app exec deploy/backend -- id -u` | `1000` | [ ] |
| K10 | Scale manuel | `kubectl -n app scale deploy/backend --replicas=4` puis `kubectl -n app get pods -l app=backend` | 4 pods Running | [ ] |
| K11 | Retour à 2 | `kubectl -n app scale deploy/backend --replicas=2` | 2 pods Running | [ ] |
| K12 | Rolling update | `kubectl -n app set image deploy/backend backend=achraf-kaou/backend:<nouveau-tag>` puis `kubectl -n app rollout status deploy/backend --timeout=120s` | nouveau ReplicaSet, aucun downtime (maxUnavailable 0) | [ ] |
| K13 | Rollback | `kubectl -n app rollout undo deploy/backend` puis `kubectl -n app rollout status deploy/backend` | retour à l'image précédente | [ ] |
| K14 | Auto-réparation | `kubectl -n app delete pod <pod-backend>` puis `kubectl -n app get pods -l app=backend` | pod recréé automatiquement, 2 Ready | [ ] |
| K15 | HPA (option) | `kubectl apply -f k8s/optional/hpa.yaml && kubectl -n app get hpa backend` | `MINPODS 2`, `MAXPODS 5`, cibles CPU affichées | [ ] |

### 3.3 Jenkins — stages nominaux

| ID | Objectif | Commande / action | Résultat attendu | Fait |
|---|---|---|---|---|
| J1 | Gitleaks | lancer le job sur `main` | stage vert, « no leaks found » | [ ] |
| J2 | Tests backend | console du stage | `npm ci` puis `node --test` : 1 test OK | [ ] |
| J3 | Hadolint | console du stage | aucun code retour ≠ 0 | [ ] |
| J4 | Build | `docker images \| grep <sha7>` dans Jenkins | images backend/frontend taguées SHA7 | [ ] |
| J5 | Trivy | console du stage | aucune vuln HIGH/CRITICAL, exit 0 | [ ] |
| J6 | Push (main) | Docker Hub | tags `<sha7>` **et** `latest` poussés | [ ] |
| J7 | Deploy (main) | `kubectl -n app get deploy -o wide` | images backend (conteneur + initContainer `migrate`) et frontend mises à jour, rollout réussi | [ ] |
| J8 | Sonar (option) | paramètre `RUN_SONAR=true` + profils Sonar | quality gate « Passed » | [ ] |

### 3.4 Jenkins — tests négatifs (à faire sur une branche jetable)

| ID | Objectif | Procédure | Résultat attendu | Fait |
|---|---|---|---|---|
| JN1 | Faux secret | créer une branche, ajouter un fichier contenant une fausse clé AWS (préfixe `AKIA` suivi de 16 caractères majuscules) et `aws_secret_access_key=...`, pousser | stage **Gitleaks rouge**, build arrêté | [ ] |
| JN2 | Image vulnérable | changer temporairement `FROM node:22-alpine` en `FROM node:14-alpine` dans `backend/Dockerfile`, pousser | stage **Trivy rouge** (exit 1) | [ ] |
| JN3 | Test cassé | remplacer `assert.strictEqual(res.status, 200)` par `201`, pousser | stage **Tests rouge** | [ ] |
| JN4 | Branche non principale | pousser une branche `feature/x` | stages **Push** et **Deploy** « skipped », aucune image/déploiement | [ ] |

> Toujours revenir à l'état initial après chaque test négatif (revert du
> commit ou suppression de la branche jetable). Aucun `git push --force`.

### 3.5 SonarQube (optionnel)

| ID | Objectif | Commande | Résultat attendu | Fait |
|---|---|---|---|---|
| S1 | Stack Sonar | `make ci-sonar-up` | `sonarqube` + `sonar-db` up | [ ] |
| S2 | UI | `curl -I http://localhost:9000` | HTTP 200 | [ ] |
| S3 | Token | UI → My Account → Security → Generate Token | token collé dans credential `sonar-token` | [ ] |
| S4 | Analyse | job avec `RUN_SONAR=true` | rapport projet `workflow-builder`, gate Passed | [ ] |
| S5 | Persistance | `docker compose -f ci/docker-compose.yml --profile sonar ps` | services `healthy`/`running` | [ ] |

### 3.6 Prometheus / Grafana / Alertmanager

| ID | Objectif | Commande | Résultat attendu | Fait |
|---|---|---|---|---|
| M1 | Release installée | `helm -n monitoring list` | `mon` `deployed` | [ ] |
| M2 | Pods monitoring | `kubectl -n monitoring get pods` | Prometheus, Grafana, Alertmanager, Node Exporter Running | [ ] |
| M3 | Cibles backend UP | `kubectl -n monitoring port-forward svc/mon-kube-prometheus-stack-prometheus 9090:9090` puis query `up{job="backend"}` | valeur `1` pour 2 pods | [ ] |
| M4 | ServiceMonitor | `kubectl -n monitoring get servicemonitor backend -o yaml` | `release: mon`, `namespaceSelector: app` | [ ] |
| M5 | Node Exporter | query `node_cpu_seconds_total` | séries non vides | [ ] |
| M6 | Dashboards | `kubectl -n monitoring port-forward svc/mon-grafana 3000:80` (admin/admin) | dashboards Kubernetes visibles, métriques app | [ ] |
| M7 | Alerte BackendDown | `kubectl -n app scale deploy/backend --replicas=0`, attendre > 1 min, query `ALERTS{alertname="BackendDown"}` | alerte `firing` (voir note) | [ ] |
| M8 | Retour | `kubectl -n app scale deploy/backend --replicas=2` | alerte repasse `inactive` | [ ] |
| M9 | Alerte 5xx (option) | provoquer des 5xx ou forcer l'expression dans Prometheus | `BackendHigh5xxRate` visible | [ ] |

> **Note M7 :** à 0 replica, les endpoints disparaissent donc la série `up`
> n'existe plus. La règle utilise volontairement
> `absent(up{job="backend"}) or up{job="backend"} == 0` pour couvrir les deux
> cas (cible absente ou scrape en échec).

---

## 4. Checklist finale (pass / fail)

| # | Critère de réussite | Pass | Fail |
|---|---|---|---|
| F1 | `docker compose config -q` et YAML valides | [ ] | [ ] |
| F2 | Stack Compose démarre, healthchecks verts, `/api` proxifié | [ ] | [ ] |
| F3 | Tous les pods `app` Ready, PVC Bound | [ ] | [ ] |
| F4 | Ingress `app.test` répond | [ ] | [ ] |
| F5 | Rolling update sans coupure + rollback OK | [ ] | [ ] |
| F6 | Auto-réparation après suppression d'un pod | [ ] | [ ] |
| F7 | Pipeline Jenkins : tous les stages verts sur `main` | [ ] | [ ] |
| F8 | Tests négatifs : Gitleaks / Trivy / Tests échouent correctement | [ ] | [ ] |
| F9 | Une branche non principale ne pousse ni ne déploie | [ ] | [ ] |
| F10 | Images taguées SHA7 sur Docker Hub | [ ] | [ ] |
| F11 | SonarQube (option) : quality gate Passed | [ ] | [ ] |
| F12 | Prometheus cibles UP, Grafana dashboards, alerte BackendDown | [ ] | [ ] |
| F13 | Node Exporter expose les métriques hôte | [ ] | [ ] |
| F14 | Aucun secret réel versionné (`.env`, kubeconfig ignorés) | [ ] | [ ] |

---

## 5. Dépannage des points de panne connus

| Symptôme | Cause probable | Solution |
|---|---|---|
| `docker: permission denied /var/run/docker.sock` | groupe docker non actif | `sudo usermod -aG docker $USER`, puis **se reconnecter** (`newgrp docker`) |
| Compose CI : `network minikube declared as external but not found` | Minikube pas démarré | `make minikube-up` avant `make ci-up` ; vérifier `docker network ls` |
| `--volumes-from jenkins` : conteneur introuvable | `container_name` modifié ou Jenkins arrêté | garder `container_name: jenkins`, `docker ps` |
| Jenkins ne déploie pas : `connection refused 127.0.0.1:8443` | kubeconfig pointe vers localhost | régénérer : `make kubeconfig` (`https://<minikube ip>:8443`) |
| `app.test` ne répond pas | entrée `/etc/hosts` absente | `make hosts` ou `curl -H 'Host: app.test' http://$(minikube ip)/` |
| Ingress sans adresse / 404 | addon ingress pas prêt | `minikube addons enable ingress` puis attendre le pod controller |
| SonarQube redémarre en boucle | `vm.max_map_count` trop bas | `echo 'vm.max_map_count=262144' \| sudo tee /etc/sysctl.d/99-sonar.conf && sudo sysctl --system` |
| Pod backend `CrashLoopBackOff` | DB pas prête / secret / migration | `kubectl -n app logs deploy/backend -c migrate`, vérifier secret et StatefulSet |
| Probes en échec | mauvais port/chemin ou UID non-root | vérifier `/healthz`, `containerPort`, `runAsUser` (backend 1000, frontend 101) |
| Trivy très lent / erreur DB | téléchargement de la base vulnérabilités | le volume `trivy-cache` conserve le cache ; relancer |
| Docker Hub `429 Too Many Requests` | limite de pulls anonymous/free | `docker login` avec un PAT, attendre, ou compte payant |
| Gitleaks faux positif | motif ressemblant à un secret | `.gitleaksignore` ciblé, après vérification manuelle |
| Init migration en boucle | Postgres pas prêt ou mauvais mot de passe | vérifier `kubectl -n app get pods`, le secret `postgres-secret` |
| Migration : `multiple default values specified for column "position_x"` | `serial` + `default(0)` dans le schéma Drizzle (corrigé en `integer`) | reconstruire l'image backend après correction, puis supprimer les pods backend |
| `DELETE /api/workflows/:id` → 500 avec contrainte FK `steps_workflow_id_workflows_id_fk` | bug applicatif préexistant : FK sans `ON DELETE CASCADE` | hors périmètre pipeline ; supprimer d'abord les steps/connections ou ajouter `onDelete: 'cascade'` |
| `kubectl apply` : images `ImagePullBackOff` | images non poussées / HUB différent | pousser les images et `kubectl set image` avec le bon `<HUB>` |

---

## 6. À exécuter manuellement

> Ces actions n'ont pas pu (ou ne doivent pas) être automatisées par l'agent.

### 6.1 Système (sudo refusé pendant la génération)

`sudo -n` a échoué (mot de passe requis). À exécuter une fois :

```bash
# 1) SonarQube uniquement : mémoire virtuelle
echo 'vm.max_map_count=262144' | sudo tee /etc/sysctl.d/99-sonar.conf
sudo sysctl --system

# 2) Si un outil manque (l'agent n'installe que ce qui manque)
sudo pacman -S --needed docker docker-compose kubectl minikube helm git make

# 3) Entrée /etc/hosts (si `make hosts` n'a pas pu écrire)
echo "$(minikube ip) app.test" | sudo tee -a /etc/hosts

# 4) Groupe docker (si nécessaire) puis reconnexion de session
sudo usermod -aG docker "$USER"
```

### 6.2 Interface Jenkins (non automatisée, volontairement)

Les plugins sont déjà dans l'image `ci/Dockerfile`. Configuration à faire
dans l'UI :

1. **Déverrouillage** : `docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword`,
   puis créer l'admin. Accès : <http://localhost:8081>.
2. **Credentials** (Manage Jenkins → Credentials → System → Global) :
   - `dockerhub` — *Username with password* : utilisateur Docker Hub + **Personal Access Token** (pas le mot de passe).
   - `kubeconfig` — *Secret file* : uploader `kubeconfig.jenkins` généré par `make kubeconfig`.
   - `sonar-token` — *Secret text* : token généré dans SonarQube (My Account → Security).
3. **Job Multibranch** : New Item → *Multibranch Pipeline* →
   - Branch Sources → **GitHub** → URL du fork ;
   - credentials GitHub (PAT) si dépôt privé ;
   - *Build Configuration* : by Jenkinsfile (chemin `Jenkinsfile`) ;
   - *Scan Multibranch Pipeline Triggers* → **Periodically if not otherwise run** → **2 minutes**
     (pas de webhook dans ce projet) ;
   - Save, puis *Scan Repository Now*.
4. **SonarQube (option)** : `make ci-sonar-up`, ouvrir <http://localhost:9000>,
   se connecter `admin/admin`, changer le mot de passe, créer le projet
   `workflow-builder`, générer un token, le stocker dans `sonar-token`.
5. **Docker Hub** : créer le dépôt public (ou privé) `<HUB>/backend` et
   `<HUB>/frontend`, vérifier la limite de pulls/pushes du compte.

### 6.3 Kubeconfig pour Jenkins (rappel)

```bash
kubectl config view --flatten --minify --context minikube \
  | sed "s#server: .*#server: https://$(minikube ip):8443#" \
  > kubeconfig.jenkins
```
Pourquoi : depuis un conteneur, `127.0.0.1` désigne le conteneur lui-même, pas
l'hôte. Le réseau Docker `minikube` expose l'API sur l'IP Minikube au port 8443.

### 6.4 Première application des manifests

Le pipeline ne fait que `kubectl set image` + `rollout status` : il suppose que
le namespace, le secret et les Deployments existent déjà. À faire une fois :

```bash
make k8s-apply
```
Pour un vrai mot de passe : copier `k8s/secret.example.yaml` vers
`k8s/secret.yaml` (ignoré par git), changer `POSTGRES_PASSWORD`, puis
`kubectl apply -f k8s/secret.yaml` avant `make k8s-apply`.

---

## 7. Vérifications statiques déjà effectuées

| Vérification | Commande | Résultat |
|---|---|---|
| YAML Kubernetes | `python3 -c "yaml.safe_load_all(...)"` | OK (7 fichiers) |
| YAML monitoring | idem | OK (3 fichiers) |
| Compose dev | `docker compose config -q` | OK |
| Compose CI | `docker compose -f ci/docker-compose.yml config -q` | OK |
| Scripts bash | `bash -n scripts/*.sh` | OK |
| Backend JS | `node --check backend/index.js` | OK |
| Lockfiles | `npm install --package-lock-only` (`postgres`, `prom-client`) | OK |
