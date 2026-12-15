# PK Services — version installable sur téléphone, avec mode hors connexion

Serveur Node.js + base SQLite + application installable (PWA).
Activités : Car Wash, Poulet & Œufs, Boutique, Informatique, **Restaurant & Bar**.

**Nouveauté v2.1** : le montant de chaque ligne (quantité × prix) et le total se calculent automatiquement pendant la saisie. La virgule décimale (2,5) est acceptée.

## Comment ça marche sans Internet
1. **Première fois : il faut Internet** pour se connecter et installer l'application sur le téléphone.
2. Ensuite l'application **s'ouvre même sans réseau** (elle est gardée dans le téléphone).
3. Sans réseau, l'utilisateur crée ses factures normalement. Elles sont **enregistrées sur le téléphone** (bandeau orange « Hors connexion », badge « À envoyer »). Il peut les voir, les imprimer ou les mettre en PDF.
4. **Dès que le réseau revient**, l'application envoie toutes les factures en attente à l'administrateur, toute seule (aussi toutes les 30 secondes et à chaque ouverture). Bouton « Envoyer maintenant » possible.
5. Si le serveur est en panne ou si la connexion coupe en plein envoi, **rien n'est perdu et rien n'est enregistré deux fois** : chaque facture a un identifiant unique, le serveur ignore un envoi déjà reçu.
6. La facture garde la date et l'heure de sa création sur le téléphone.

## Ce qui reste garanti
- Un seul administrateur ; vous créez, bloquez et réactivez les comptes (onglet « Utilisateurs »). Pas d'inscription libre.
- Facture **non modifiable et non supprimable**, ni dans l'application, ni côté serveur (la base la refuse).
- Un utilisateur ne voit que ses factures ; l'administrateur voit tout, avec les totaux par activité et par devise (FC / USD).
- Mention PAYEZ CASH, PDF téléchargeable.
- **Sauvegarde automatique** de la base : une copie par jour dans `data/backups/` (les 14 dernières sont gardées). Copiez ce dossier de temps en temps ailleurs (clé USB, autre ordinateur).

## Limites à connaître
- L'envoi automatique a lieu quand l'application est ouverte (ou revient au premier plan). Un téléphone ne peut pas toujours envoyer en arrière-plan : si une facture reste « À envoyer », ouvrez l'application avec du réseau.
- Une facture non envoyée **n'existe que sur ce téléphone** : ne désinstallez pas l'application et n'effacez pas les données du navigateur avant l'envoi.
- La session reste ouverte 14 jours. Si elle expire, l'application demande de se reconnecter (Internet nécessaire) ; les factures en attente sont conservées et envoyées après la connexion.
- Un utilisateur bloqué ne peut plus envoyer : ses factures restent sur son téléphone.
- Le numéro de facture est créé sur le téléphone (ex. `RB-261211-5QJBU`) pour pouvoir imprimer hors ligne.

## Installation du serveur
1. Installez Node.js **22.13 ou plus récent** (https://nodejs.org, version LTS).
2. Dans ce dossier : `npm install`
3. Copiez `.env.example` en `.env`, puis changez `ADMIN_PASSWORD` et `JWT_SECRET` (longue phrase aléatoire).
4. `npm start`, puis ouvrez http://localhost:3000 et connectez-vous avec l'identifiant admin.

Si vous aviez déjà une base `data/pk.db` de la version précédente, elle est mise à jour automatiquement, sans perdre les factures.

## Mettre en ligne (obligatoire pour les téléphones)
L'installation sur téléphone et le mode hors connexion demandent une adresse **HTTPS** (https://...). Sans HTTPS, le navigateur refuse d'installer l'application.

1. Louez un petit serveur (VPS) avec Linux et installez Node.js comme ci-dessus.
2. Prenez un nom de domaine (même un sous-domaine gratuit) qui pointe vers l'adresse du serveur.
3. Gardez l'application toujours active : `npm i -g pm2 && pm2 start server.js --name pk && pm2 save && pm2 startup`
4. Installez **Caddy** (HTTPS automatique) et mettez dans son fichier `Caddyfile` :

       pk.votredomaine.com {
           reverse_proxy localhost:3000
       }

5. Dans `.env` : `COOKIE_SECURE=true` et `TRUST_PROXY=1`, puis `pm2 restart pk`.

## Installer sur le téléphone
- **Android (Chrome)** : ouvrez l'adresse, connectez-vous, puis bouton « Installer l'application » dans l'application, ou menu ⋮ → « Installer l'application ».
- **iPhone (Safari)** : ouvrez l'adresse, bouton Partager → « Sur l'écran d'accueil ».
Ouvrez l'application une fois avec du réseau après l'installation : elle se prépare pour le mode hors connexion.
