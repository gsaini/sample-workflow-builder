# Kubernetes — application 3-tiers

Manifests YAML simples (sans Helm ni Kustomize) pour le namespace `app`.

| Fichier | Contenu |
|---|---|
| `namespace.yaml` | Namespace `app` |
| `secret.example.yaml` | Secret `postgres-secret` (valeurs d'exemple) |
| `postgres.yaml` | Service + StatefulSet + `volumeClaimTemplates` (PVC 1Gi) |
| `backend.yaml` | Deployment (2 replicas) + Service `backend:3001` |
| `frontend.yaml` | Deployment (2 replicas) + Service `frontend:80` |
| `ingress.yaml` | Ingress `app.local`, `ingressClassName: nginx` |
| `optional/hpa.yaml` | HPA CPU 2→5 replicas (metrics-server requis) |

## Ordre d'application

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/secret.example.yaml   # ou k8s/secret.yaml avec un vrai mot de passe
kubectl apply -f k8s/postgres.yaml
kubectl -n app rollout status statefulset/postgres --timeout=120s
kubectl apply -f k8s/backend.yaml -f k8s/frontend.yaml -f k8s/ingress.yaml
kubectl -n app rollout status deploy/backend --timeout=120s
kubectl -n app rollout status deploy/frontend --timeout=120s
```

Le `Makefile` (`make k8s-apply`) enchaîne ces commandes.

## Gestion des migrations de base

Le repo fournit `backend/migrate.js` (Drizzle, migrations SQL dans
`backend/db/migrations/`). Le backend applique donc les migrations via un
**initContainer** `migrate` du Deployment `backend` : il exécute
`node migrate.js` avant le conteneur applicatif, avec quelques tentatives tant
que Postgres n'est pas prêt.

Pourquoi un initContainer plutôt qu'un Job ?

- Aucune commande d'ordonnancement supplémentaire : le schéma est toujours à
  jour avant le démarrage de l'API, avec la même image que le backend.
- Inconvénient assumé : les 2 replicas lancent chacun `migrate.js`. Le script
  Drizzle est idempotent ; en cas de course, le pod réessaie. Pour de la
  production stricte, préférer un `Job` unique ou un outil comme Flyway.

Après un changement de version d'image :

```bash
kubectl -n app set image deploy/backend migrate=<HUB>/backend:<TAG> backend=<HUB>/backend:<TAG>
kubectl -n app rollout status deploy/backend --timeout=120s
```
Le conteneur `backend` **et** l'initContainer `migrate` sont mis à jour pour
que les migrations tournent avec exactement le code déployé.

## Images

Les manifests référencent `<DOCKERHUB_USER>/backend` et
`<DOCKERHUB_USER>/frontend` avec le tag `latest` (remplacé par le tag `SHA`
court lors du déploiement Jenkins via `kubectl set image`). Remplacer
`achraf-kaou` si votre compte Docker Hub diffère.
