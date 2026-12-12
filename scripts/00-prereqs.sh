#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# 00-prereqs.sh — Vérification (idempotente) des prérequis de la machine hôte.
#
# Objectif : échouer tôt et clairement si un outil manque, plutôt que de
# découvrir le problème au milieu du pipeline. On ne réinstalle rien ici :
# l'installation système se fait via pacman (voir docs/TEST_PLAN.md).
# ---------------------------------------------------------------------------
set -euo pipefail

log()  { printf '\033[1;34m[prereqs]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m  OK\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m  ATTENTION\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m  MANQUANT\033[0m %s\n' "$*"; }

MISSING=0

require() {
  # require <commande> <paquet pacman> <raison>
  local cmd="$1" pkg="$2" why="$3"
  if command -v "$cmd" >/dev/null 2>&1; then
    ok "$cmd ($why) — $(command -v "$cmd")"
  else
    fail "$cmd ($why). Installer : sudo pacman -S --needed $pkg"
    MISSING=1
  fi
}

log "Vérification des outils"
require docker  docker        "build et exécution des conteneurs"
require git     git           "versionnement du code"
require make    make          "raccourcis du Makefile"
require kubectl kubectl       "déploiement Kubernetes"
require minikube minikube     "cluster local"
# docker compose est un plugin : on teste la sous-commande, pas un binaire.
if docker compose version >/dev/null 2>&1; then
  ok "docker compose ($(docker compose version --short 2>/dev/null || echo présent))"
else
  fail "docker compose. Installer : sudo pacman -S --needed docker-compose"
  MISSING=1
fi
# Helm sert uniquement au monitoring (kube-prometheus-stack).
if command -v helm >/dev/null 2>&1; then
  ok "helm ($(helm version --short 2>/dev/null || echo présent))"
else
  warn "helm absent : nécessaire seulement pour l'étape monitoring (pacman -S helm)"
fi
# Node/npm sont utiles pour npm install --package-lock-only sur la machine hôte.
if command -v node >/dev/null 2>&1; then
  ok "node ($(node --version))"
else
  warn "node absent : utile seulement pour régénérer les lockfiles côté hôte"
fi

log "Vérification du démon Docker"
if docker info >/dev/null 2>&1; then
  ok "démon Docker actif et accessible"
else
  warn "démon Docker inaccessible. Démarrer : sudo systemctl enable --now docker"
fi

log "Vérification du groupe docker"
if id -nG | tr ' ' '\n' | grep -qx docker; then
  ok "l'utilisateur courant est membre du groupe docker"
else
  warn "l'utilisateur n'est pas dans le groupe docker."
  warn "Exécuter : sudo usermod -aG docker \$USER  puis se RECONNECTER (newgrp docker)."
fi

echo
if [ "$MISSING" -eq 1 ]; then
  fail "Des outils obligatoires sont manquants (voir ci-dessus)."
  exit 1
fi
log "Tous les prérequis obligatoires sont satisfaits."
