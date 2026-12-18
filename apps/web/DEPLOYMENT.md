# Déploiement et intégrations sur le VPS

Ce document est le point de reprise pour Codex sur le VPS. Déployer la branche `easy-compta` de `renodek/ekwo-os`, avec Node.js 22.12+ et PostgreSQL 17 recommandé. L’application reste sur PostgreSQL natif. Les DSN, mots de passe et jetons doivent rester dans les fichiers d’environnement privés du VPS.

Les abonnements et le webhook FedaPay sont décrits dans le [guide de facturation](BILLING.md). Sur un VPS déjà installé, appliquer `web:init-billing` avant le premier démarrage de cette version. Pour une installation neuve, `web:init` installe aussi le module. Accorder ensuite les droits SQL prévus dans le guide.

Pour le Bénin, le [guide e-MECeF](MECEF.md) décrit la migration, les variables privées et la recette de la facturation normalisée sur la machine de test.

## Ordre de déploiement

1. Identifier le service, son répertoire de travail, son domaine HTTPS et le dossier PostgreSQL concerné. Vérifier l’accès au dépôt et conserver le commit actuellement déployé.
2. Sauvegarder et tester la restauration de la base avant une évolution du schéma. Sur un environnement neuf, créer une base dédiée. Sur une installation Easy Compta existante, réutiliser **exactement** le nom du dossier, le pays, l’identité locale et l’exercice d’origine.
3. Installer les dépendances avec `npm ci`, puis lancer `npm run web:build` depuis la racine. Exécuter `npm run web:init` avec le profil d’installation décrit dans le [README](README.md). Il réutilise l’historique existant et installe aussi les migrations du module `einvoicing`. Il active le module pour le dossier initial. Pour un autre dossier, faire activer `einvoicing` par le propriétaire avant de l’utiliser.
4. Lancer `npm run web:start` avec un utilisateur système dédié, le DSN du rôle `easy_compta_web` et les variables de connexion du README. Lancer derrière un proxy HTTPS qui transmet les en-têtes standards et dimensionner le délai à au moins 50 secondes si le modèle IA passe par plusieurs appels. Par défaut le processus écoute sur `127.0.0.1:3000`.
5. Brancher et valider chaque prestataire en **bac à sable**. Passer en production après confirmation des comptes bancaires associés, du prestataire réglementaire, des formulaires pris en charge et du fournisseur du modèle.

Le processus web n’a besoin ni des droits PostgreSQL d’administration ni du fichier qui contient le DSN d’installation. Les sorties HTTP exposent les états de traitement. Les secrets des prestataires sont lus uniquement côté serveur. Pour exploiter les intégrations, employer une identité membre du dossier avec les droits appropriés, notamment `bank.write`, `filings.write` et les droits du module de facturation.

## Variables des connecteurs

Les URL sont des **bases**. Un chemin de base est conservé quand l’application ajoute la route. Le serveur utilise HTTPS, avec HTTP autorisé sur la boucle locale pour un adaptateur exécuté sur le VPS. Les redirections sont refusées. Chaque connecteur est facultatif et indépendant.

| Fonction | Variables |
| --- | --- |
| Banque Qonto en lecture | `EASY_COMPTA_QONTO_LOGIN`, `EASY_COMPTA_QONTO_SECRET`. Le compte Qonto est associé par IBAN et devise au compte du dossier. La fenêtre se termine aujourd’hui et son solde d’ouverture est déduit du solde actuel et des mouvements reçus. Pour une période close, utiliser un relevé historique via la passerelle. |
| Banque via une passerelle | `EASY_COMPTA_BANK_URL`, `EASY_COMPTA_BANK_TOKEN`. Si ces variables sont renseignées, la passerelle est utilisée. |
| Facturation électronique | `EASY_COMPTA_INVOICE_URL`, `EASY_COMPTA_INVOICE_TOKEN`, `EASY_COMPTA_INVOICE_SERVICE` (nom stable enregistré avec l’envoi). |
| Déclarations | `EASY_COMPTA_TAX_URL`, `EASY_COMPTA_TAX_TOKEN`, `EASY_COMPTA_TAX_SERVICE` (nom stable enregistré avec le dépôt). |
| Assistant IA | `EASY_COMPTA_AI_URL`, `EASY_COMPTA_AI_TOKEN`, `EASY_COMPTA_AI_MODEL`. Pour une API compatible OpenAI, l’URL de base se termine typiquement par `/v1/`. Le modèle doit prendre en charge les appels d’outils. |

### Contrats pour les passerelles

Les appels sont des POST JSON avec `Authorization: Bearer <jeton>`. Les POST d’émission portent `Idempotency-Key`. La passerelle doit mémoriser la première réponse d’émission et renvoyer **la même référence** pour une clé rejouée, y compris après une réponse perdue. La clé de facturation identifie le document et le prestataire. Une correction d’un envoi déjà reçu se traite selon le parcours du prestataire et du moteur. La facturation électronique et le dépôt fiscal nécessitent chacun un adaptateur vers le prestataire habilité pour le dossier. Les formats et autorisations dépendent du pays. Pour un dossier français, choisir la plateforme agréée pour les factures et le canal habilité pour le type de déclaration concerné.

| Route | Entrée | Sortie |
| --- | --- | --- |
| `bank/statements` | `companyId`, `accountId`, `currency`, `from`, `to`. Mapper ces UUID au compte bancaire autorisé côté passerelle. | `{"files":[{"format":"camt.053","filename":"releve.xml","content":"…"}]}`. Formats `camt.053`, `coda`, `cfonb120`, `csv`. Un CSV suppose un profil déjà enregistré sur le compte. Jusqu’à 20 fichiers par réponse. |
| `invoices/send` | `file` (nom, type MIME, texte, empreinte, profil) et `metadata` (dossier, document, destinataire, émetteur). Voir [le type de transport](../../packages/core/src/einvoicing/transport.ts). | `{"state":"submitted","reference":"…","message":"…"}`. États possibles également `accepted_by_access_point`, `delivered`, `rejected`. Le connecteur conditionne le passage à `delivered` à une preuve du prestataire. |
| `invoices/status` | `reference`. | Même vocabulaire d’états, avec `failed` en plus. `reference` est facultative pour cette interrogation. |
| `filings/send` | `filingId`, `companyId`, `country`, `report`, `from`, `to`, `boxes` (champs `box`, `kind`, `amount` où le montant est une chaîne décimale). | `{"state":"submitted","reference":"…","message":"…"}`. Peut répondre `accepted` ou `rejected` si la décision est déjà connue. Fournir la référence durable du dépôt. |
| `filings/status` | `reference`, `filingId`. | `submitted`, `accepted`, `rejected`, puis éventuellement `paid` après enregistrement de l’acceptation. |
| `chat/completions` | Contrat OpenAI Chat Completions avec outils. Ceux-ci exposent uniquement des agrégats et des cases de déclaration pour le dossier et la période sélectionnés. | `choices[0].message` avec texte ou appels d’outils. Les données envoyées au modèle sont la question et les résultats de lecture demandés. |

L’émission et la transmission sont deux actions. Pour les factures, le moteur conserve le document réglementaire et les états de remise et de livraison. Pour les déclarations, l’adaptateur transforme les cases figées en charge utile du canal réglementaire. Un dépôt préparé peut être relu avant confirmation. Les accusés d’état et les références sont stockés dans PostgreSQL, tandis que l’archivage des fichiers d’accusé et la réception de factures entrantes restent hors de cette intégration web.

### Synchronisation programmée

Après un premier essai depuis **Intégrations**, lancer `npm run web:sync-bank` depuis la racine avec le même rôle PostgreSQL et les paramètres bancaires du service web. Ajouter les variables suivantes au fichier privé de la tâche.

- `EASY_COMPTA_SYNC_COMPANY` reçoit l’UUID du dossier.
- `EASY_COMPTA_SYNC_ACCOUNTS` reçoit la liste des UUID des comptes séparés par des virgules.
- `EASY_COMPTA_SYNC_DAYS` fixe la fenêtre de reprise, avec sept jours par défaut. Le moteur reconnaît les relevés et opérations déjà importés. Les nouvelles opérations arrivent à rapprocher.

La commande est ponctuelle, avec un code de sortie non nul si un compte échoue. La planification est à configurer sur le VPS, par exemple via un minuteur systemd avec `OnCalendar=daily` et `Persistent=true`.

## Vérifications de recette

- Vérifier `GET /api/status`, la connexion à l’application et le bon dossier.
- Importer deux fois le même relevé en bac à sable et confirmer que le deuxième passage ne crée aucune ligne.
- Générer le fichier réglementaire d’une vente complète et comptabilisée. Le transmettre en bac à sable, actualiser le statut et vérifier la référence durable.
- Préparer la déclaration d’une période valide, vérifier ses cases, transmettre en bac à sable et récupérer l’accusé d’état.
- Demander une analyse à l’assistant. Vérifier que le modèle appelle un outil de lecture et que les chiffres concordent avec le tableau de bord.
- Vérifier les journaux du service et du minuteur, puis contrôler que le DSN administrateur est absent de l’environnement des deux processus.

En cas de retour arrière, repointer le service web vers la version précédente. Préserver les livres et les traces d’émission. Une restauration de base et une reprise de transmissions doivent tenir compte des références déjà prises par les prestataires.
