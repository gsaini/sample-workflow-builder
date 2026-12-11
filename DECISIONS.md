# Journal des décisions (DECISIONS.md)

> Toutes les ambiguïtés rencontrées et les choix par défaut pris en autonomie.
> Format : **Contexte → Option choisie → Alternatives → Recommandation**.

---

## D1. URL du fork et utilisateur Docker Hub

- **Contexte :** le brief contient `<URL_DU_FORK>` et `<DOCKERHUB_USER>` non
  renseignés. Le remote Git réel est `github.com/Achraf-Kaou/sample-workflow-builder`.
- **Option choisie :** `HUB = achraf-kaou` (déduit du propriétaire du dépôt) ;
  branche par défaut `main` (confirmée par `origin/HEAD`).
- **Alternatives :** laisser `yourdockerhubuser` (casserait les noms d'images) ;
  utiliser un fichier de configuration séparé (complexité inutile).
- **Recommandation :** remplacer `achraf-kaou` par votre vrai compte Docker Hub
  dans `Jenkinsfile` (variable `HUB`) **et** dans `k8s/*.yaml` (champ `image`),
  ou lancer `make k8s-apply` puis `kubectl set image` avec le bon préfixe.

## D2. Version de Node

- **Contexte :** le repo mélange `require()` (`backend/index.js`) et modules
  ESM (`backend/db/`, `backend/services/`, `migrate.js`), sans `"type": "module"`
  ni `engines`. Node 20 refuse ce mélange ; Node ≥ 22.12 détecte l'ESM et
  autorise `require(ESM)`.
- **Option choisie :** `node:22-alpine` pour le build et l'exécution.
- **Alternatives :** Node 20 + conversion complète en ESM (risque de régression) ;
  Node 26 (non LTS).
- **Recommandation :** garder Node 22 LTS. À terme, ajouter un fichier
  `backend/package.json` avec `"type": "module"` et convertir `index.js` en
  imports, pour supprimer cette dépendance à la détection automatique.

## D3. Dépendance `postgres` manquante (bloquant corrigé)

- **Contexte :** `backend/db/queries.js` et `migrate.js` importent le paquet
  `postgres`, absent de `package.json` **et** du lockfile → l'image démarre puis
  plante (`ERR_MODULE_NOT_FOUND`). Le pipeline n'aurait jamais pu déployer.
- **Option choisie :** ajouter `postgres@^3.4.11` aux dépendances et régénérer
  le lockfile avec `npm install --package-lock-only` (exception autorisée).
- **Alternatives :** ignorer (image non fonctionnelle) ; réécrire les requêtes
  avec `pg` (changement de code plus large).
- **Recommandation :** conserver ce correctif et le proposer en amont au fork.

## D4. `backend/.env` était versionné

- **Contexte :** un `backend/.env` existait dans Git avec des identifiants de
  test (`testuser`/`testpassword`). La consigne impose `.env` dans `.gitignore`.
- **Option choisie :** `git rm --cached backend/.env` (fichier **conservé sur le
  disque**), ajout de `.gitignore` et d'un `backend/.env.example`.
- **Alternatives :** supprimer le fichier (perte de travail local) ; le laisser
  versionné (contraire à la consigne sécurité).
- **Recommandation :** ne jamais committer de `.env`. En local, copier
  `backend/.env.example` vers `backend/.env` si besoin.

## D5. Aucun test dans le repo

- **Contexte :** `npm test` valait `echo "Error: no test specified" && exit 1`.
  Le stage Jenkins « Tests » aurait donc toujours échoué.
- **Option choisie :** ajout d'un test de fumée `backend/test/health.test.js`
  (test natif `node:test`) qui démarre l'app sur un port éphémère et vérifie
  `/healthz` ; `index.js` exporte l'app et n'écoute que si exécuté directement ;
  script `test` = `node --test test/`. Aucun test n'a été exécuté pendant la
  génération (consigne respectée).
- **Alternatives :** rendre le stage non bloquant (masque les régressions) ;
  supprimer le stage (contraire au brief).
- **Recommandation :** compléter avec de vrais tests d'API une fois la base
  disponible (`supertest` ou tests d'intégration).

## D6. Gestion des migrations base de données

- **Contexte :** le repo fournit `backend/migrate.js` + migrations Drizzle ;
  il faut choisir initContainer ou Job.
- **Option choisie :** **initContainer** `migrate` dans le Deployment backend,
  avec 30 tentatives (Postgres peut démarrer après). Toujours aligné sur l'image
  du backend déployé.
- **Alternatives :** Job unique (plus propre mais nécessite de recréer le Job à
  chaque release et de gérer l'ordre dans le pipeline) ; migration manuelle.
- **Recommandation :** pour un vrai production, passer à un Job unique exécuté
  avant le déploiement. Inconvénient assumé ici : les 2 replicas lancent la
  migration en parallèle ; Drizzle est idempotent et le pod réessaie en cas de
  course.

## D7. Tests négatifs et secrets dans le pipeline

- **Contexte :** il faut que Gitleaks/Trivy/tests échouent réellement, sans
  exposer de secrets dans les logs.
- **Option choisie :** commandes `sh` en **guillemets simples** pour les étapes
  à secrets (push, deploy, sonar) afin que le shell résolve `$DOCKER_PASS`,
  `$IMG_B`, `$KUBECONFIG_FILE` ; Groovy n'interpole jamais ces valeurs.
- **Alternatives :** interpolation Groovy (fuite potentielle dans les logs).
- **Recommandation :** conserver cette règle pour toute nouvelle étape utilisant
  un credential.

## D8. Option SonarQube

- **Contexte :** SonarQube est optionnel et lourd.
- **Option choisie :** services `sonarqube`/`sonar-db` sous `profiles: [sonar]`
  (non démarrés par défaut) et paramètre booléen `RUN_SONAR` (false par défaut)
  dans le Jenkinsfile. La configuration UI n'est pas automatisée (interdiction
  de Jenkins Configuration as Code).
- **Alternatives :** always-on (consomme RAM/CPU) ; plugin Jenkins (non retenu).
- **Recommandation :** garder désactivé pour la démo principale, l'activer
  seulement pour la preuve du quality gate.

## D9. Ciblage du ServiceMonitor

- **Contexte :** la release Prometheus `mon` tourne dans `monitoring`, le
  Service backend dans `app`. Un ServiceMonitor sans `namespaceSelector`
  cherche dans son propre namespace.
- **Option choisie :** ServiceMonitor dans `monitoring`, label `release: mon`,
  `namespaceSelector.matchNames: [app]`, `jobLabel: app` → `job="backend"`.
  PrometheusRule également labellisée `release: mon`.
- **Alternatives :** placer le ServiceMonitor dans `app` en supposant que
  Prometheus observe tous les namespaces (plus fragile).
- **Recommandation :** conserver le `namespaceSelector` explicite.

## D10. Alerte BackendDown et test `scale --replicas=0`

- **Contexte :** `up == 0` ne se déclenche pas quand les endpoints disparaissent
  (0 replica supprime la cible). Or le brief demande de tester via
  `scale --replicas=0`.
- **Option choisie :** expression
  `absent(up{job="backend"}) or up{job="backend"} == 0`, `for: 1m`.
- **Alternatives :** `up == 0` seul (le test échouerait) ; alerte sur
  `kube_deployment_status_replicas_available` (moins direct).
- **Recommandation :** garder cette expression ; elle couvre panne de scrape et
  absence totale de cible.

## D11. Routage Ingress

- **Contexte :** le frontend nginx proxifie déjà `/api` vers le backend ; on peut
  exposer une seule route ou deux.
- **Option choisie :** Ingress unique `app.test/ → service frontend:80`.
- **Note exécution :** le domaine `.local` a été abandonné au profit de `.test`
  car `nsswitch.conf` route `.local` vers `mdns_minimal` (qui répond NOTFOUND
  et empêche la lecture de `/etc/hosts` sur cette machine) ; `.test` est réservé
  par l'IANA et se résout via `/etc/hosts`.
- **Alternatives :** route `/api → backend:3001` dans l'Ingress (duplique le
  proxy nginx, mais utile si on se passe du frontend).
- **Recommandation :** conserver la route unique ; c'est plus simple et cela
  garde le même comportement qu'en Compose.

## D12. Tags d'images dans les manifests K8s

- **Contexte :** Jenkins construit des images taguées SHA court, les manifests
  doivent rester simples et versionnables.
- **Option choisie :** manifests en `:latest` + `imagePullPolicy: IfNotPresent`,
  puis `kubectl set image` (SHA court) dans le stage Deploy, **pour le conteneur
  applicatif ET pour l'initContainer `migrate`**. Le stage Push pousse aussi
  `:latest` (aligné sur `main`) afin que les manifests aient une image de
  démarrage valide.
- **Alternatives :** template `envsubst`/`sed` au déploiement (plus fragile) ;
  Kustomize/Helm (hors périmètre) ; ne pousser que le SHA (l'initContainer
  `:latest` serait alors introuvable).
- **Recommandation :** pour un environnement réel, appliquer les manifests avec
  l'image SHA via `kubectl set image` (déjà fait) et éviter `:latest` en prod.

## D13. `sudo -n` indisponible

- **Contexte :** `sudo -n true` échoue (mot de passe requis). Aucune commande
  système n'a été exécutée.
- **Option choisie :** le script `00-prereqs.sh` détecte l'échec, affiche la
  commande et poursuit ; `vm.max_map_count` et `/etc/hosts` sont documentés dans
  la section « À exécuter manuellement » de `docs/TEST_PLAN.md`.
- **Alternatives :** boucler sur sudo (interdit par le brief).
- **Recommandation :** exécuter une fois les commandes de `TEST_PLAN.md` §6.1.

## D14. Dossier `Projects/` (clone imbriqué non versionné)

- **Contexte :** un dossier `Projects/` contenant une copie complète du dépôt
  (avec son propre `.git`) existe à la racine et n'était pas suivi.
- **Option choisie :** ajout de `Projects/` au `.gitignore`, **aucune
  suppression** (règle de sécurité).
- **Alternatives :** supprimer le dossier (destructif, hors de ma responsabilité).
- **Recommandation :** vérifier son origine puis le supprimer vous-même s'il
  s'agit d'un clone accidentel.

## D15. Jenkins en root + socket Docker

- **Contexte :** `docker compose` CI doit utiliser le démon hôte et le pipeline
  utilise `--volumes-from jenkins`.
- **Option choisie :** `user: root`, `/var/run/docker.sock` monté, conteneur
  nommé `jenkins`. C'est le compromis académique standard.
- **Alternatives :** Docker-in-Docker rootless (plus sûr mais plus complexe) ;
  agent SSH séparé.
- **Recommandation :** acceptable pour un poste local de TP ; jamais en
  production. Documenter le risque : l'accès au socket = accès root à l'hôte.

## D16. Identifiants de démonstration

- **Contexte :** SonarQube et Postgres ont besoin d'identifiants pour démarrer.
- **Option choisie :** valeurs d'exemple (`change-me`, `sonar`/`sonar`),
  `k8s/secret.example.yaml`, `.env.example`, aucun secret réel.
- **Alternatives :** variables aléatoires générées (complexité).
- **Recommandation :** remplacer ces valeurs avant toute démonstration publique.

## D17. Ordre réseau Minikube / Compose CI

- **Contexte :** `ci/docker-compose.yml` déclare le réseau `minikube` comme
  `external`, créé seulement par `minikube start --driver=docker`.
- **Option choisie :** démarrer Minikube avant `make ci-up` ; documenté dans
  `TEST_PLAN.md`.
- **Alternatives :** créer un réseau dédié (le pipeline ne pourrait plus joindre
  l'API Minikube par son IP).
- **Recommandation :** respecter l'ordre `minikube-up` → `ci-up`.

---

## Ce qui n'a pas pu être fait pendant la génération

- **Aucun service n'a été démarré** (Docker Compose, Jenkins, Minikube,
  monitoring) et **aucun test d'exécution/pipeline n'a été lancé**, conformément
  à la consigne « PAS DE TESTS ». Les vérifications sont statiques.
- **`sudo -n` a échoué** : `vm.max_map_count`, `/etc/hosts` et une éventuelle
  installation pacman restent manuels (voir `TEST_PLAN.md` §6.1).
- **Pas de `git push`** ni de configuration de l'UI Jenkins (volontaire) :
  credentials `dockerhub`, `kubeconfig`, `sonar-token` et job Multibranch à créer
  à la main (`TEST_PLAN.md` §6.2).
