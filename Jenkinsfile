// ---------------------------------------------------------------------------
// Jenkinsfile déclaratif — prévu pour un job Multibranch Pipeline.
//
// Philosophie :
// - les outils de scan (gitleaks, hadolint, trivy, sonar) tournent en
//   conteneurs jetables : rien à installer sur l'agent ;
// - les conteneurs qui ont besoin du workspace utilisent --volumes-from jenkins
//   (d'où le container_name obligatoire dans ci/docker-compose.yml) ;
// - les secrets sont résolus par le SHELL (guillemets simples), jamais par
//   Groovy, pour ne pas les exposer dans les logs de build.
// ---------------------------------------------------------------------------
pipeline {
  agent any

  options {
    timestamps()
    buildDiscarder(logRotator(numToKeepStr: '20'))
    timeout(time: 30, unit: 'MINUTES')
  }

  parameters {
    booleanParam(
      name: 'RUN_SONAR',
      defaultValue: false,
      description: 'Exécuter l analyse SonarQube (nécessite le profil sonar démarré)'
    )
  }

  environment {
    // Remplacer par votre compte Docker Hub si différent.
    HUB   = 'achraf-kaou'
    // Tag = 7 premiers caractères du SHA Git (traçabilité image <-> commit).
    TAG   = "${env.GIT_COMMIT ? env.GIT_COMMIT.substring(0, 7) : 'local'}"
    IMG_B = "${HUB}/backend:${TAG}"
    IMG_F = "${HUB}/frontend:${TAG}"
    // $WORKSPACE doit rester littéral : il est résolu par le shell du conteneur.
    RUN   = 'docker run --rm --volumes-from jenkins -w $WORKSPACE'
  }

  stages {
    stage('Secrets scan (Gitleaks)') {
      steps {
        // Échoue si un secret est détecté dans le dépôt (historique inclus).
        sh "${RUN} zricethezav/gitleaks:latest detect --source . --no-banner"
      }
    }

    stage('Tests backend') {
      steps {
        // Node 22 = version utilisée par l'image backend (require(ESM)).
        sh "${RUN} node:22-alpine sh -c 'cd backend && npm ci && npm test'"
      }
    }

    stage('Lint Dockerfiles (Hadolint)') {
      steps {
        sh 'docker run --rm -i hadolint/hadolint < backend/Dockerfile'
        sh 'docker run --rm -i hadolint/hadolint < frontend/Dockerfile'
      }
    }

    stage('Build images') {
      steps {
        sh "docker build -t ${IMG_B} backend"
        sh "docker build -t ${IMG_F} frontend"
      }
    }

    stage('Scan images (Trivy)') {
      steps {
        // Le cache évite de re-télécharger la base de vulnérabilités.
        sh "docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v trivy-cache:/root/.cache/trivy aquasec/trivy:latest image --severity HIGH,CRITICAL --exit-code 1 ${IMG_B}"
        sh "docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v trivy-cache:/root/.cache/trivy aquasec/trivy:latest image --severity HIGH,CRITICAL --exit-code 1 ${IMG_F}"
      }
    }

    stage('SonarQube (optionnel)') {
      when {
        expression { params.RUN_SONAR }
      }
      steps {
        withCredentials([string(credentialsId: 'sonar-token', variable: 'SONAR_TOKEN')]) {
          // -e SONAR_TOKEN sans valeur : le conteneur hérite de la variable du shell.
          sh "${RUN} --network cinet -e SONAR_HOST_URL=http://sonarqube:9000 -e SONAR_TOKEN sonarsource/sonar-scanner-cli -Dsonar.qualitygate.wait=true"
        }
      }
    }

    stage('Push Docker Hub') {
      when {
        branch 'main'
      }
      steps {
        withCredentials([usernamePassword(credentialsId: 'dockerhub', usernameVariable: 'DOCKER_USER', passwordVariable: 'DOCKER_PASS')]) {
          // Guillemets simples : $DOCKER_PASS/$IMG_B sont résolus par le shell.
          sh '''
            echo "$DOCKER_PASS" | docker login -u "$DOCKER_USER" --password-stdin
            docker push "$IMG_B"
            docker push "$IMG_F"
            # "latest" sert d'image par défaut aux manifests (initContainer
            # de migration notamment). On le maintient aligné sur la branche main.
            docker tag "$IMG_B" "$HUB/backend:latest"
            docker tag "$IMG_F" "$HUB/frontend:latest"
            docker push "$HUB/backend:latest"
            docker push "$HUB/frontend:latest"
          '''
        }
      }
    }

    stage('Deploy Kubernetes') {
      when {
        branch 'main'
      }
      steps {
        // Le kubeconfig est fourni par le credential "file" et pointe vers
        // l'API Minikube (https://<minikube ip>:8443), pas 127.0.0.1.
        withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG_FILE')]) {
          sh '''
            export KUBECONFIG="$KUBECONFIG_FILE"
            # On met à jour le conteneur applicatif ET l'initContainer de
            # migration : les migrations doivent tourner avec le code déployé.
            kubectl -n app set image deployment/backend migrate="$IMG_B" backend="$IMG_B"
            kubectl -n app set image deployment/frontend frontend="$IMG_F"
            kubectl -n app rollout status deployment/backend --timeout=120s
            kubectl -n app rollout status deployment/frontend --timeout=120s
          '''
        }
      }
    }
  }
}
