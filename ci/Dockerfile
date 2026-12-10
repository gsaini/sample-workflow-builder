# Image Jenkins : Jenkins LTS + CLI Docker + kubectl.
# Le démon Docker n'est PAS embarqué : on monte /var/run/docker.sock (Docker-outside-of-Docker).
FROM jenkins/jenkins:lts-jdk17

# Nécessaire pour installer docker.io et kubectl.
USER root

# Version de kubectl surchargeable : doit rester à +/-1 minor du cluster.
ARG KUBECTL_VERSION=v1.34.0
# Architecture forcée (x86_64) : suffisant pour le poste/Minikube cible.
ARG TARGETARCH=amd64

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      docker.io \
 && curl -fsSLo /usr/local/bin/kubectl \
      "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${TARGETARCH}/kubectl" \
 && chmod +x /usr/local/bin/kubectl \
 && rm -rf /var/lib/apt/lists/*

# Plugins installés de façon déclarative (PAS de Jenkins Configuration as Code).
COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt

# L'entrypoint Jenkins repasse sur l'utilisateur jenkins ; on reste root dans le
# compose (user: root) pour accéder au socket Docker et utiliser --volumes-from.
USER jenkins
