# e-MECeF Bénin

Easy Compta utilise le JWT de la machine dans l’en-tête `Authorization: Bearer <jeton>`. Le module d’émission utilise le **bac à sable de la DGI**. Les factures qui y sont transmises doivent provenir d’un dossier de recette avec des données de test. Sources [Swagger officiel](https://developper.impots.bj/sygmef-emcf/swagger/index.html) · [SDK et exemple JavaScript](https://developper.impots.bj/sygmef-emcf/authorized/Sdk.html).

## Configurer le VPS

1. Depuis la racine, lancer `npm run web:init-mecef` avec le DSN administrateur utilisé pour les migrations. Sur une nouvelle installation, `npm run web:init` installe aussi le registre. La migration conserve les demandes déjà enregistrées. Le serveur web utilise le rôle applicatif habituel et les droits du dossier.
2. Associer une machine de test à un dossier béninois en XOF. Renseigner l’IFU de la machine dans le champ fiscal `tax_number` du dossier. Utiliser le nom du dossier, son adresse et ses identifiants de test pour les PDF. Pour les cas avec IFU client, le formulaire de création d’un contact comporte le champ **Identifiant fiscal**.
3. Configurer les variables ci-dessous dans l’environnement privé du serveur web. Construire avec `npm run web:build` et redémarrer le serveur. Le jeton reste côté serveur.
4. Exécuter `npm run web:mecef-status` depuis cet environnement. La commande vérifie en lecture seule le NIM et indique la validité du jeton et les demandes en attente.

| Variable | Valeur |
| --- | --- |
| `EASY_COMPTA_MECEF_TEST_TOKEN` | JWT actif créé dans **Gérer les jetons** sur la machine de test. |
| `EASY_COMPTA_MECEF_TEST_NIM` | NIM de la machine attendue. Les espaces de présentation sont acceptés. |
| `EASY_COMPTA_MECEF_TEST_COMPANY` | UUID exact du dossier comptable de recette. |
| `EASY_COMPTA_MECEF_TEST_IFU` | IFU vendeur de 13 chiffres, identique dans le dossier et les réponses de statut de la DGI. |
| `EASY_COMPTA_MECEF_TEST_OPERATOR` | Nom de l’opérateur de recette affiché dans l’envoi. |

Le NIM et le jeton suffisent à lancer la commande de statut seule. L’UUID, l’IFU et le nom de l’opérateur sont requis pour activer la commande d’émission dans l’interface. Conserver le NIM du dossier pour la durée de la recette, y compris lorsque le jeton est renouvelé.

## Utiliser le parcours

Depuis **Ventes**, ouvrir une facture comptabilisée et choisir **Facture normalisée e-MECeF**. Sélectionner vente locale ou exportation, le groupe fiscal de chaque article et les modes de paiement. Un avoir intégral peut être créé depuis une facture déjà certifiée dans Easy Compta. L’avoir reprend la référence MECeF/DGI d’origine et utilise FA ou EA selon la vente d’origine.

| Cas | Comportement en recette |
| --- | --- |
| Groupes A à F | Les codes TVA béninois connus suggèrent A, B ou C. Le groupe reste explicite par article. Easy Compta contrôle sa cohérence avec le taux comptable et le référentiel actuel de la machine. |
| Prix et TVA | La DGI attend un prix unitaire TTC entier en XOF. Easy Compta répartit la TVA facturée du groupe comptable et vérifie que le prix unitaire envoyé permet de retrouver le total de la ligne. Une facture avec une représentation incompatible est bloquée avant envoi. |
| AIB | Comptabiliser le prélèvement sur une ligne dédiée avec le compte et le code fiscal adaptés au dossier. À l’émission, marquer la ligne **Ligne d’AIB** et choisir A ou B. Le taux vient de `taxGroups`, le montant attendu vient de la ligne déjà comptabilisée. Faire valider en recette les taux applicables et les cas avec ou sans IFU. |
| Taxe spécifique | Comptabiliser le montant sur une ligne dédiée, puis sélectionner **Taxe spécifique d’un article** et rattacher la ligne à l’article. Le champ API reçoit le montant pour la quantité totale de l’article. |
| Taxe de séjour | Le Swagger v1 ne décrit pas de champ dédié. En recette, utiliser une ligne comptabilisée nommée pour la taxe de séjour avec le groupe fiscal applicable, puis sélectionner **Taxe de séjour facturée en article**. Ce traitement doit être validé sur le cas 11 avec la DGI avant de le déclarer conforme. |

Saisir les prélèvements sur les comptes validés pour le dossier, avec une taxe comptable à taux nul pour les lignes d’AIB et de taxe spécifique. Easy Compta rapproche les montants déjà comptabilisés. Le module ne crée pas de déclarations d’AIB ni de retenues au paiement.

### Confirmer et imprimer

1. **Demander les totaux** réserve localement une tentative avant d’envoyer `POST /api/invoice`. Easy Compta stocke l’UID, le détail envoyé et la réponse DGI. Le manuel indique environ deux minutes pour finaliser et au plus dix demandes en attente.
2. Comparer les montants. La confirmation exige l’égalité des totaux TTC, TVA, AIB et taxe spécifique. Le contrôle compare aussi les totaux par groupe lorsque la facture ne comporte pas de taxe spécifique. En cas d’écart, annuler la demande et corriger le dossier avant de soumettre à nouveau.
3. **Certifier** appelle `PUT /api/invoice/{uid}/confirm`. **Annuler la demande** appelle `PUT /api/invoice/{uid}/cancel`. Le Swagger et le SDK utilisent `PUT`.
4. Le **PDF de test** reprend l’instantané du dossier et les éléments DGI conservés dans PostgreSQL. Scanner le QR et vérifier les articles, les montants et les mentions pour chaque scénario. [Vérification des factures sur le portail de test](https://developper.impots.bj/sygmef-test/verification)

### Reprendre une demande interrompue

**Vérifier auprès de la DGI** affiche les demandes en attente. Une réponse incertaine ou un processus arrêté bloque un nouvel envoi du même document. Lorsqu’un UID encore en attente peut être rapproché de la tentative par sa date et son contenu, **Rapprocher la demande** rétablit son état. Si les totaux initiaux n’ont pas été reçus, annuler cette demande avant de recommencer. Si le portail ne montre plus de demande en attente, retrouver le résultat dans l’espace DGI avant toute intervention. Le statut v1 liste les demandes en attente et ne prouve pas qu’une demande disparue est certifiée ou annulée.

## Recette et auto-déclaration

Le document d’auto-déclaration fourni par la DGI propose 20 scénarios. La recette réelle doit produire une facture et une capture lisible avec QR pour chaque scénario déclaré applicable.

| Scénarios proposés | Vérification dans le bac à sable DGI |
| --- | --- |
| 1–5 | Ventes locales A/B, lignes mixtes, quantités fractionnaires, IFU client. |
| 6 | Avoir FA, avec le code MECeF/DGI de la vente d’origine. |
| 7–10 | Taxe spécifique, AIB A/B et combinaison des deux. |
| 11 | Taxe de séjour. Faire confirmer la représentation facturée en article. |
| 12–15 | Groupe D, TPS (E), avec ou sans taxe spécifique. |
| 16–20 | Ventes EV et avoirs EA, groupe C, lignes mixtes et TPS. |

En automatisation locale, des réponses simulées couvrent les groupes, AIB, taxe spécifique, les types FV/FA/EV/EA, le blocage sur écart, la reprise après annulation et le PDF avec QR. Les captures de l’auto-déclaration doivent venir de la machine de test de la DGI. La configuration de production intervient après approbation du SFE. [Procédure d’approbation de la DGI](https://e-mecef.impots.bj/#accessTest)
