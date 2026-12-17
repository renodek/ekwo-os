# Abonnements Easy Compta et FedaPay

## Ce que le client paie

Un compte créé dans l’interface ouvre un dossier comptable au Bénin et un essai de **14 jours**. Une adresse déjà inscrite conserve le même compte, le même dossier et les dates d’accès. Changer la casse de l’adresse ou se reconnecter ne relance pas l’essai. L’inscription actuelle ne vérifie pas la propriété de l’adresse par e-mail et ne propose pas encore la réinitialisation de mot de passe.

Le prix de référence est mensuel, en **XOF / FCFA**. L’abonnement annuel coûte dix fois ce prix et donne douze mois d’accès. Avec 5 000 FCFA par mois, l’année coûte 50 000 FCFA. Avec 10 000 FCFA par mois, l’année coûte 100 000 FCFA. La rubrique **Tarification** est réservée au compte opérateur défini sur le serveur par `EASY_COMPTA_USER_ID`. Une modification s’applique aux nouveaux paiements et conserve le montant des transactions déjà créées.

Le renouvellement est manuel dans **Abonnement**. Une durée payée est ajoutée après l’essai ou à l’échéance déjà acquise si elle est encore à venir. Sinon, elle commence à la confirmation du paiement. Les durées payées utilisent le calendrier, avec un mois ou un an. À l’expiration de l’accès, l’utilisateur retrouve son dossier, l’écran d’abonnement et l’historique des paiements. Le serveur bloque les appels comptables et la synchronisation bancaire planifiée.

## Préparer PostgreSQL sur le VPS

Sauvegarder la base, suivre le [guide de déploiement](DEPLOYMENT.md) et installer les dépendances avec `npm ci`. Sur une installation neuve, `npm run web:init` installe aussi le module d’abonnement. Sur une installation Easy Compta existante, conserver le dossier, les comptes, les exercices et le rôle SQL en place, puis appliquer seulement l’étape ci-dessous.

Avec le DSN administrateur disponible **uniquement pour la commande d’installation**, appliquer le module.

```sh
npm run web:init-billing
```

Le script charge le pack Bénin si nécessaire, prépare les tables privées de facturation et active le mode partagé du moteur pour que chaque personne puisse créer son propre dossier avec ses propres droits. `EASY_COMPTA_MONTHLY_XOF` permet de choisir le prix initial. La valeur par défaut est **5 000 FCFA**. Une nouvelle exécution conserve le prix enregistré dans le back-office.

Dans `psql`, accorder le rôle de facturation au **rôle SQL du serveur web**, en adaptant le nom si besoin.

```sql
GRANT authenticated, easy_compta_billing TO easy_compta_web;
```

Le rôle `easy_compta_billing` s’utilise uniquement par le processus serveur. Les accès comptables des clients passent par l’API web et les politiques PostgreSQL qui isolent les dossiers. Les identifiants du VPS, du rôle SQL et de l’opérateur restent réservés à l’administration. Le compte opérateur existant commence son essai lors de sa première connexion après installation du module et conserve l’accès à la tarification après son expiration.

## Brancher FedaPay

Renseigner ces variables dans le fichier privé d’environnement de l’unité du serveur web, puis reconstruire avec `npm run web:build` et redémarrer `npm run web:start`.

| Variable | Valeur |
| --- | --- |
| `FEDAPAY_MODE` | `sandbox` pour la recette, `live` pour les futurs paiements réels. Valeur par défaut `sandbox`. Le minuteur de synchronisation bancaire doit utiliser le même mode. |
| `FEDAPAY_SECRET_KEY` | Clé **secrète API** de l’environnement choisi. |
| `FEDAPAY_WEBHOOK_SECRET` | Secret de signature du **webhook** de ce même environnement. |
| `EASY_COMPTA_ORIGIN` | Origine publique exacte en HTTPS, déjà utilisée par le serveur Easy Compta. |

La page de paiement est hébergée par FedaPay. Easy Compta l’ouvre avec le lien obtenu par son serveur. Lorsqu’aucune des deux clés secrètes n’est renseignée, les essais et la tarification restent disponibles, avec le paiement en ligne désactivé. Les deux paramètres se configurent ensemble.

Dans FedaPay, créer un webhook sur `https://TON-DOMAINE/api/fedapay/webhook` avec les événements `transaction.approved`, `transaction.declined`, `transaction.canceled` et, si proposé, `transaction.refunded`. Garder cette route accessible sans connexion utilisateur et transférer l’en-tête `X-Fedapay-Signature` avec le corps de requête intact. Le serveur vérifie la signature sur les octets bruts, puis relit la transaction chez FedaPay. Le navigateur peut aussi demander cette vérification après son retour ou depuis l’historique. La transaction doit correspondre à une commande du compte, et le montant et la devise XOF doivent correspondre au prix enregistré. Les notifications répétées ne prolongent pas plusieurs fois la même commande.

Les paiements de recette sont conservés séparément des paiements réels. En passant en mode `live`, seuls les paiements du mode réel donnent droit à une période payée. Pour un marchand multi-environnements, conserver les références historiques et s’assurer que chaque URL de webhook vise l’instance dans le bon mode.

## Vérification avant ouverture

1. Créer deux comptes fictifs et vérifier que chacun dispose d’un dossier béninois distinct et de 14 jours d’essai. Vérifier qu’une deuxième inscription à la même adresse est refusée.
2. Avec le compte opérateur, modifier le prix mensuel et vérifier le prix annuel sur le compte client. Ouvrir une session de paiement FedaPay et vérifier la devise et le montant affichés.
3. En bac à sable, confirmer un paiement mensuel et un annuel. Vérifier le retour navigateur, la réception du webhook et les dates d’accès. Rejouer la notification et vérifier que l’échéance reste identique.
4. Contrôler qu’un paiement en attente, refusé ou annulé n’ouvre pas l’accès, et qu’un dossier expiré reste accessible dans **Abonnement**. Renouveler ce dossier.
5. Configurer et tester le mode de production uniquement avec les clés et le webhook du marchand de production. Mettre des limites de trafic sur les routes d’inscription et de connexion dans le reverse proxy si le service est ouvert au public.

Les tests automatisés du protocole se lancent avec `node --test apps/web/test/fedapay.test.js`. L’implémentation reprend le flux de création, de jeton et de signature de [Danhome Jobs, branche dev](https://github.com/renodek/danhome-jobs/blob/97e8978/src/lib/fedapay.ts), avec vérification serveur du paiement avant attribution de l’accès.
