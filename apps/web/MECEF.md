# e-MECeF Bénin

La DGI fournit un jeton JWT rattaché à une machine e-MECeF. Le serveur Easy Compta l’envoie dans l’en-tête HTTP `Authorization: Bearer <jeton>`. Les identifiants personnels du portail servent à la gestion des machines et des jetons. Sources [Swagger de la DGI](https://developper.impots.bj/sygmef-emcf/swagger/index.html) · [SDK et exemple JavaScript](https://developper.impots.bj/sygmef-emcf/authorized/Sdk.html).

## Vérifier la machine de test

Utiliser un jeton créé pour la machine de test, dans l’environnement privé de la commande sur le VPS.

| Variable | Valeur |
| --- | --- |
| `EASY_COMPTA_MECEF_TEST_TOKEN` | Jeton JWT actif, fourni par **Gérer les jetons**. |
| `EASY_COMPTA_MECEF_TEST_NIM` | NIM de la machine attendue, tel qu’affiché dans le portail. Les espaces de présentation sont acceptés. |

Depuis la racine, dans l’environnement qui contient ces variables.

```sh
npm run web:mecef-status
```

La commande utilise les deux routes de statut en lecture seule sur le bac à sable de la DGI. Elle vérifie que le NIM renvoyé correspond à la machine attendue et affiche la version, la validité annoncée et le nombre de demandes en attente. Le jeton reste dans l’environnement du serveur.

## Émission et recette

Le client HTTP du bac à sable couvre les routes de statut et de référentiels, la lecture d’une demande en attente, la demande de facture et sa finalisation. La procédure API décrit le parcours suivant.

1. Envoyer la demande en `POST /api/invoice` et conserver l’UID et les totaux e-MECeF.
2. Comparer les totaux e-MECeF et Easy Compta avant de finaliser. Le manuel API v1.0 indique une fenêtre de deux minutes pour cette étape et un maximum de dix demandes en attente.
3. Confirmer en `PUT /api/invoice/{uid}/confirm` ou annuler en `PUT /api/invoice/{uid}/cancel`. Le Swagger et l’exemple JavaScript de la DGI utilisent `PUT`.
4. Conserver la date de certification, le code MECeF/DGI, le contenu du QR, les compteurs et le NIM. Comparer l’exemplaire imprimé à la facture affichée par le [portail de vérification de test](https://developper.impots.bj/sygmef-test/verification).

La couche HTTP peut renvoyer une issue incertaine après une interruption ou une réponse ambiguë. Elle ne renvoie alors jamais une demande de facture automatiquement. L’intégration métier devra conserver les demandes dans PostgreSQL et prévoir leur rapprochement avant toute relance. Le `GET /api/invoice/{uid}` est documenté pour **les demandes en attente**. La disparition d’une demande de la liste d’attente ne suffit pas à établir sa certification.

La suite du raccordement comprend la correspondance entre les taxes du dossier Bénin et les groupes fiscaux e-MECeF, le rapprochement des totaux, la conservation de la certification et l’impression du QR. Le document d’auto-déclaration fourni contient 20 scénarios proposés et demande des captures lisibles avec QR pour les types pris en charge. Reporter dans le formulaire les cas effectivement exécutés et les capacités effectivement vérifiées avant de soumettre le dossier. [Procédure de la DGI](https://e-mecef.impots.bj/#accessTest).
