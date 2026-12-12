/pipeline {
  agent any

  options {
    timestamps()
    buildDiscarder(logRotator(numToKeepStr: '20'))
    timeout(time: 30, unit: 'MINUTES')
  }

  environment {
    HUB   = 'achrafkaou1'
    // Tag = 7 premiers caractères du SHA Git (traçabilité image <-> commit).
    TAG   = "${env.GIT_COMMIT ? env.GIT_COMMIT.substring(0, 7) : 'local'}"
    IMG_B = "${HUB}/backend:${TAG}"
    IMG_F = "${HUB}/frontend:${TAG}"
  }

  stages {
    stage('Tests') {
      steps {
        sh 'cd backend && npm ci && npm test'
      }
    }

    stage('Build') {
      steps {
        sh "docker build -t ${IMG_B} -t ${HUB}/backend:latest backend"
        sh "docker build -t ${IMG_F} -t ${HUB}/frontend:latest frontend"
      }
    }

    stage('Push Docker Hub') {
      when {
        branch 'main'
      }
      steps {
        withCredentials([usernamePassword(credentialsId: 'dockerhub', usernameVariable: 'DOCKER_USER', passwordVariable: 'DOCKER_PASS')]) {
          // Guillemets simples : les variables sont résolues par le shell.
          sh '''
            echo "$DOCKER_PASS" | docker login -u "$DOCKER_USER" --password-stdin
            docker push "$IMG_B"
            docker push "$IMG_F"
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
        // Le kubeconfig pointe vers l'API Minikube (https://<minikube ip>:8443).
        withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG_FILE')]) {
          sh '''
            export KUBECONFIG="$KUBECONFIG_FILE"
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
