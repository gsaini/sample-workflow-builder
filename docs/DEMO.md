# Démo & soutenance — guide simple

> Application 3-tiers (**React + Node/Express + PostgreSQL**) conteneurisée,
> déployée sur **Minikube**, livrée par un pipeline **Jenkins** (sécurité
> intégrée) et supervisée par **Prometheus / Grafana / Alertmanager**.

---

## 1. Remise en route (à faire avant la démo)

```bash
make prereqs        # vérifie docker, kubectl, minikube, helm, git, make
make minikube-up    # cluster + ingress + metrics-server
make hosts          # ajoute app.test dans /etc/hosts (sudo)
make images         # construit les images DANS Minikube (secours sans Docker Hub)
make k8s-apply      # namespace, secret, postgres, backend, frontend, ingress
make monitoring-up  # kube-prometheus-stack + ServiceMonitor + règles d'alerte
make ci-up          # Jenkins sur http://localhost:8081
```

Si `make hosts` ne peut pas écrire (sudo) :

```bash
echo "$(minikube ip) app.test" | sudo tee -a /etc/hosts
```

### Accès / interfaces web

| Quoi | URL | Identifiants |
|---|---|---|
| Application | <http://app.test> | — |
| Jenkins | <http://localhost:8081> | admin créé au 1er lancement |
| Grafana | `kubectl -n monitoring port-forward svc/mon-grafana 3000:80` → <http://localhost:3000> | `admin` / `admin` |
| Prometheus | `kubectl -n monitoring port-forward svc/mon-kube-prometheus-stack-prometheus 9090:9090` → <http://localhost:9090> | — |
| Alertmanager | `kubectl -n monitoring port-forward svc/mon-kube-prometheus-stack-alertmanager 9093:9093` → <http://localhost:9093> | — |
| Dashboard K8s | `minikube dashboard` | — |
| Docker Hub | <https://hub.docker.com> | compte `achraf-kaou` (ou le vôtre) |

> Mot de passe initial Jenkins :
> `docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword`

---

## 2. Tests manuels (10 vérifications rapides)

```bash
# 1. Les 5 pods sont prêts
kubectl -n app get pods

# 2. L'application répond à travers l'Ingress
curl -I http://app.test/
curl -s http://app.test/api/workflows

# 3. La base est persistante
kubectl -n app get pvc

# 4. La migration a tourné dans l'initContainer
kubectl -n app logs deploy/backend -c migrate --tail=5

# 5. Scale manuel : 4 puis retour à 2
kubectl -n app scale deploy/backend --replicas=4
kubectl -n app get pods -l app=backend
kubectl -n app scale deploy/backend --replicas=2

# 6. Rolling update + rollback
kubectl -n app rollout restart deploy/backend
kubectl -n app rollout status deploy/backend
kubectl -n app rollout undo deploy/backend
kubectl -n app rollout status deploy/backend

# 7. Auto-réparation
kubectl -n app delete pod -l app=backend --wait=false
kubectl -n app get pods -l app=backend

# 8. Prometheus voit les 2 pods backend (valeur 1)
kubectl -n monitoring port-forward svc/mon-kube-prometheus-stack-prometheus 9090:9090
#   → requête : up{job="backend"}

# 9. Alerte BackendDown
kubectl -n app scale deploy/backend --replicas=0
#   attendre ~2 min, requête : ALERTS{alertname="BackendDown"}   → firing
kubectl -n app scale deploy/backend --replicas=2

# 10. Jenkins : job sur main → stages verts
#     Gitleaks → Tests → Hadolint → Build → Trivy → Push → Deploy
```

Résultats attendus : pods `1/1 Running`, HTTP `200`, PVC `Bound`,
`Migrations applied successfully!`, alerte `firing` puis `inactive`,
tous les stages Jenkins verts.

Pour les tests négatifs (montrer que le pipeline bloque) :

| Test | Action | Résultat attendu |
|---|---|---|
| Secret | ajouter un faux `AKIA...` dans une branche jetable | stage **Gitleaks** rouge |
| Vulnérabilité | passer `FROM node:22-alpine` à `node:14-alpine` dans `backend/Dockerfile` | stage **Trivy** rouge |
| Test cassé | modifier une assertion de `backend/test/health.test.js` | stage **Tests** rouge |

Toujours revenir à l'état initial ensuite (revert, pas de `push --force`).

---

## 3. Plan de présentation (12–15 min)

| # | Slide / moment | Ce que je dis | Ce que je montre |
|---|---|---|---|
| 1 | Contexte (30 s) | « Application 3-tiers + pipeline DevSecOps + monitoring » | schéma d'architecture |
| 2 | Architecture (1 min) | frontend → backend → Postgres, Ingress, CI/CD, monitoring | `docs/TEST_PLAN.md` §1.1 |
| 3 | Git (1 min) | travail par branche + PR, commits conventionnels (Lab 1/2) | `git log --oneline`, branche `devops/pipeline`, PR GitHub |
| 4 | Docker (2 min) | images reproductibles, multi-stage, non-root | `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml` |
| 5 | Kubernetes (3 min) | orchestration, probes, migration, scaling, auto-réparation | `k8s/`, puis démo `scale`, `rollout restart`, `delete pod` |
| 6 | Jenkins (3 min) | CI/CD : build → scan → push → deploy | UI Jenkins + `Jenkinsfile` + un build |
| 7 | DevSecOps (2 min) | Gitleaks (secrets), Hadolint (Dockerfile), Trivy (vulns) | console des stages + fichiers de config |
| 8 | Monitoring (2 min) | métriques, dashboards, alerte | Prometheus `up{job="backend"}`, Grafana, alerte `BackendDown` |
| 9 | Bilan (1 min) | difficultés rencontrées et choix | `DECISIONS.md` |
| 10 | Questions | — | — |

**Phrase d'accroche :** « J'ai choisi ces outils parce que chacun couvre une
étape du cycle de vie : Git pour le code, Docker pour le livrable, Kubernetes
pour l'exécution, Jenkins pour l'automatisation, les scanners pour la sécurité
et Prometheus/Grafana pour l'exploitation. »

**Lien avec les labs :** Lab 1/2 → Git et Pull Requests ; Lab 3 → pipeline
CI/CD ; Lab 5 → application 3-tiers sur Kubernetes ; Lab 6 → monitoring
Prometheus/Grafana. Le Lab 4 (Azure App Service) est remplacé ici par un
équivalent local Kubernetes, car tout le projet tourne sur Minikube.

---

## 4. Les outils : pourquoi, où, quelle configuration, quelle interface

| Outil | Pourquoi je l'utilise | Où il intervient | Configuration que j'ai écrite | Interface de gestion |
|---|---|---|---|---|
| **Git / GitHub** | versionner, travailler par branche, faire une PR | tout le projet | `.gitignore`, commits conventionnels, branche `devops/pipeline` | GitHub (web) |
| **Docker** | produire un livrable identique partout | build des images backend/frontend | `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `.dockerignore` | CLI `docker` |
| **Docker Compose** | lancer la stack complète en local | dev (`docker-compose.yml`) et CI (`ci/docker-compose.yml`) | `docker-compose.yml`, `ci/docker-compose.yml` | CLI `docker compose` |
| **Kubernetes / Minikube** | orchestration : réplicas, probes, rolling update, self-healing | déploiement de l'application | `k8s/namespace.yaml`, `secret.example.yaml`, `postgres.yaml`, `backend.yaml`, `frontend.yaml`, `ingress.yaml`, `optional/hpa.yaml` | `kubectl`, `minikube dashboard` |
| **Jenkins** | automatiser tests → build → scan → push → deploy | CI/CD | `Jenkinsfile`, `ci/Dockerfile`, `ci/plugins.txt`, `ci/docker-compose.yml` | <http://localhost:8081> |
| **Gitleaks** | bloquer les secrets dans le dépôt | stage `Secrets scan (Gitleaks)` | `Jenkinsfile` (conteneur jetable), aucun secret versionné | console Jenkins |
| **Hadolint** | linter les Dockerfiles | stage `Lint Dockerfiles (Hadolint)` | `Jenkinsfile` | console Jenkins |
| **Trivy** | bloquer les images avec CVE HIGH/CRITICAL | stage `Scan images (Trivy)` | `Jenkinsfile` + volume `trivy-cache` | console Jenkins |
| **Prometheus** | collecter les métriques de l'app et du cluster | scrape `/metrics` toutes les 30 s | `monitoring/servicemonitor-backend.yaml`, `monitoring/values.yaml`, endpoint `/metrics` dans `backend/index.js` | <http://localhost:9090> |
| **Grafana** | visualiser les métriques | dashboards Kubernetes + app | `monitoring/values.yaml` (release `mon`, admin, ressources) | <http://localhost:3000> |
| **Alertmanager** | router les alertes | alertes Prometheus | `monitoring/prometheusrule.yaml` (`BackendDown`, `BackendHigh5xxRate`) | <http://localhost:9093> |
| **Node Exporter** | métriques de la machine hôte | CPU/RAM/disque/réseau | activé dans `monitoring/values.yaml` | Prometheus (requêtes) |

### Extraits à montrer pendant la présentation

- **Docker multi-stage + non-root** : `backend/Dockerfile`, `frontend/Dockerfile`.
- **Proxy API + SPA** : `frontend/nginx.conf` (`location /api/`).
- **Migration automatique** : `k8s/backend.yaml`, initContainer `migrate`.
- **Probes** : `k8s/backend.yaml` (`/healthz`), `k8s/frontend.yaml`.
- **Sécurité des pods** : `securityContext` (UID 1000 backend, 101 frontend).
- **Stages Jenkins** : ouvrir `Jenkinsfile` et montrer l'ordre des stages.
- **Métriques** : `backend/index.js` (`/metrics`, histogramme HTTP).
- **Alerte** : `monitoring/prometheusrule.yaml` (`absent(...) or up == 0`).
- **Choix argumentés** : `DECISIONS.md`.

---

## 5. Ce qu'il faut préparer dans Jenkins (une fois)

1. Déverrouiller Jenkins et créer l'admin.
2. Credentials → Global :
   - `dockerhub` : *Username with password* (utilisateur + **PAT** Docker Hub) ;
   - `kubeconfig` : *Secret file* → uploader `kubeconfig.jenkins`
     (généré par `make kubeconfig`).
3. Créer un job **Multibranch Pipeline** sur le fork GitHub, chemin
   `Jenkinsfile`, scan toutes les 2 minutes.
4. Pousser la branche, puis merger dans `main` : seuls `main` déclenche
   **Push** et **Deploy**.

> Astuce démo sans Docker Hub : utiliser `make images` pour construire les
> images dans Minikube, puis montrer le pipeline uniquement sur les stages de
> test/scan (couper avant Push/Deploy) ou expliquer que ces stages sont
> conditionnés à `main`.

---

## 6. Nettoyage (si besoin de repartir de zéro)

```bash
helm uninstall mon -n monitoring
kubectl delete namespace app monitoring
docker compose -f ci/docker-compose.yml down -v
minikube stop          # ou : minikube delete (repart de zéro)
```

Ne pas supprimer `postgres-db`, `redis-cache` ni les volumes d'autres projets :
ce sont des ressources personnelles hors projet.
