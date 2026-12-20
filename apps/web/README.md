# Easy Compta Web

Interface française autonome pour le moteur de comptabilité Easy Compta. Le navigateur appelle le serveur web sur la même origine. Le serveur dialogue avec **PostgreSQL sur le VPS**, via le pilote `postgres`. Les états comptables et la validation des écritures viennent des fonctions du moteur.

## Essayer le dossier fictif

Depuis la racine du dépôt, avec Node.js 22.12 ou plus récent.

```sh
npm ci
npm run web:build
npm run web:start
```

Ouvrir `http://127.0.0.1:3000/`. En démonstration, les contacts et brouillons créés pendant l’essai restent en mémoire jusqu’au rechargement de la page.

Le bouton **Aide** ouvre le guide de l’écran ou du formulaire en cours. Le panneau donne aussi accès à l’ensemble des guides et à la recherche par mot-clé.

## Installer sur un PostgreSQL vierge

Utiliser une base PostgreSQL dédiée et un rôle d’installation capable de créer les rôles de compatibilité SQL du moteur. Les droits du rôle d’installation sont distincts des droits du serveur web. L’initialisation applique les migrations du dépôt, charge les données de référence du pays choisi, crée le compte local et ouvre le premier exercice.

Le processus qui exécute `npm run web:init` reçoit ces variables d’environnement.

| Variable | Valeur |
| --- | --- |
| `EASY_COMPTA_ADMIN_DATABASE_URL` | DSN PostgreSQL du rôle qui installe le schéma. |
| `EASY_COMPTA_USER_ID` | UUID du compte local. Générer par exemple avec `uuidgen`. |
| `EASY_COMPTA_USER_EMAIL` | Adresse de connexion du compte local. |
| `EASY_COMPTA_COMPANY` | Nom du dossier à créer. |
| `EASY_COMPTA_COUNTRY` | Code du pays du dossier, par exemple `FR`. |
| `EASY_COMPTA_FISCAL_YEAR_START` | Premier jour de l’exercice, au format `AAAA-MM-JJ`. |
| `EASY_COMPTA_CHART_CODE`, `EASY_COMPTA_LANGUAGE`, `EASY_COMPTA_TERRITORY`, `EASY_COMPTA_RETURN_PERIOD` | Choix du pack lorsqu’ils sont nécessaires pour ce dossier. |

Pour une base déjà initialisée, utiliser l’UUID d’une personne qui figure dans `company_members` et qui dispose des droits attendus. Le script d’installation est destiné à une base dédiée gérée par Easy Compta.

Créer ensuite le rôle SQL du processus web depuis une session `psql` administrative. Saisir son mot de passe à l’invite de `\password`.

```sql
CREATE ROLE easy_compta_web LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
GRANT authenticated, easy_compta_billing TO easy_compta_web;
\password easy_compta_web
```

En production, placer le serveur web derrière un reverse proxy HTTPS. Par défaut, il écoute sur `127.0.0.1:3000`. Générer le hash du mot de passe de connexion applicatif depuis Bash.

```bash
read -rs -p 'Mot de passe Easy Compta : ' easy_compta_password
printf '\n'
export EASY_COMPTA_PASSWORD_HASH="$(printf '%s' "$easy_compta_password" | npm run --silent web:hash-password)"
unset easy_compta_password
```

Fournir les variables ci-dessous à `npm run web:start`, par exemple via le fichier d’environnement privé de l’unité systemd. Ne pas fournir le DSN administrateur au processus web.

| Variable | Valeur |
| --- | --- |
| `EASY_COMPTA_DATABASE_URL` | DSN du rôle `easy_compta_web`. Une connexion distante utilise TLS avec validation du certificat. |
| `EASY_COMPTA_ORIGIN` | Origine exacte du site, par exemple `https://compta.example.org`. |
| `EASY_COMPTA_USER_ID`, `EASY_COMPTA_USER_EMAIL` | Identité du compte local enregistré dans le dossier. |
| `EASY_COMPTA_PASSWORD_HASH` | Valeur générée ci-dessus. |
| `HOST`, `PORT` | Adresse et port d’écoute du serveur, facultatifs. |

Le compte opérateur existant conserve l’administration des tarifs. Les clients s’inscrivent dans leurs propres dossiers et renouvellent leur abonnement via FedaPay. Avant de démarrer une instance PostgreSQL, appliquer le [guide Abonnements et FedaPay](BILLING.md).

Les sessions utilisent un cookie HTTP-only, expirent au bout de huit heures et prennent fin au redémarrage du serveur. Chaque requête SQL agit comme la personne configurée à l’intérieur d’une transaction et reste soumise aux politiques RLS du moteur. Les identifiants PostgreSQL restent sur le serveur.

## Fonctionnalités et périmètre

- **Pilotage** avec indicateurs issus du moteur, graphique mensuel, raccourcis vers les contrôles et documents récents.
- **Ventes et achats** avec listes filtrables, détail, création de factures à plusieurs lignes, simulation de l’écriture et confirmation de la comptabilisation.
- **Contacts** avec répertoire et création de clients et fournisseurs.
- **Banque** avec lecture des comptes et opérations déjà importées, filtrées selon leur statut.
- **Comptabilité et fiscalité** avec journal, balance, cases de déclaration calculées et état d’un dépôt déjà enregistré. Les vues tabulaires permettent d’exporter la page affichée en CSV.

L’écran **Intégrations** propose la synchronisation bancaire, la transmission des factures électroniques et déclarations, et un assistant IA en lecture. Le [guide de déploiement et de configuration des prestataires](DEPLOYMENT.md) détaille les variables, routes et vérifications pour reprendre le déploiement sur le VPS. La consultation des références a porté sur les pages publiques, dont l’index des fonctionnalités, ainsi que sur les contrats du moteur dans ce dépôt. Sources [Index public Ekwo](https://ekwo.ai/llms.txt), [services opérés](../../docs/cloud-services.md), [analyse financière](../../docs/analysis.md), [déclarations](../../docs/filing.md).
