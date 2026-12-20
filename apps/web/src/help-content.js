export const topics = {
  dashboard: {
    title: 'Prendre en main le tableau de bord',
    steps: [
      'Choisis l’entreprise dans Dossier comptable. Les chiffres et les documents affichés dépendent de ce dossier.',
      'Vérifie la période à côté du titre. Les cartes et le graphique résument l’activité de la période sélectionnée.',
      'Utilise À traiter pour ouvrir la liste des documents ou des opérations à contrôler. Pour saisir une première facture, crée d’abord le contact, puis clique sur Nouvelle facture.',
    ],
    related: ['account', 'period', 'contacts', 'draft'],
  },
  account: {
    title: 'Créer un compte ou se connecter',
    steps: [
      'Dans Connexion et compte, choisis Créer un compte si tu découvres Easy Compta. Saisis le nom de l’entreprise, ton adresse e-mail et un mot de passe d’au moins 12 caractères.',
      'La création du compte ouvre un essai gratuit de 14 jours, utilisable une seule fois par compte. Lors d’une prochaine visite, connecte-toi avec la même adresse pour retrouver ton dossier.',
      'Le dossier de démonstration contient des données fictives. Les contacts et brouillons saisis dans ce mode sont réinitialisés au rechargement de la page.',
    ],
    related: ['dashboard', 'subscription'],
  },
  period: {
    title: 'Choisir une période et exporter la vue',
    steps: [
      'Clique sur les dates à côté du titre, renseigne Du et Au, puis clique sur Appliquer. En Fiscalité, utilise les dates de ta période de déclaration.',
      'Si la liste propose un filtre, choisis le statut recherché. Utilise Précédent et Suivant quand plusieurs pages sont disponibles.',
      'CSV de la vue exporte les lignes de la page affichée, avec le filtre et la période en cours. Pour une liste paginée, répète l’export sur les pages voulues.',
    ],
  },
  contacts: {
    title: 'Créer un client ou un fournisseur',
    steps: [
      'Ouvre Contacts → Nouveau contact. Saisis le nom et choisis Client, Fournisseur ou Client et fournisseur selon l’usage.',
      'Complète les coordonnées utiles. Au Bénin, renseigne l’IFU du tiers dans Identifiant fiscal lorsqu’il s’applique à la facture.',
      'Enregistre le contact, puis sélectionne-le dans le champ Tiers de la facture.',
    ],
    related: ['draft', 'mecef'],
  },
  sales: {
    title: 'Consulter et saisir les ventes',
    steps: [
      'Dans Ventes, choisis la période et le filtre. Clique sur la référence pour consulter les lignes et le statut du document.',
      'Pour une vente client, clique sur Nouvelle facture, sélectionne le tiers et saisis les lignes. Enregistre le brouillon, puis ouvre-le pour simuler et confirmer sa comptabilisation.',
      'Pour un dossier béninois de recette configuré, ouvre Facture normalisée e-MECeF depuis la facture comptabilisée pour accéder au processus DGI de test.',
    ],
    related: ['draft', 'posting', 'mecef', 'period'],
  },
  purchases: {
    title: 'Saisir et retrouver une facture fournisseur',
    steps: [
      'Dans Achats, clique sur Facture fournisseur. Choisis le fournisseur et renseigne la référence figurant sur sa facture.',
      'Vérifie la date, l’échéance et les lignes. Enregistre le brouillon, puis simule et confirme la comptabilisation depuis le détail.',
      'Consulte la liste Achats pour retrouver le document. Les filtres permettent d’isoler les brouillons, les factures payées ou en retard.',
    ],
    related: ['draft', 'posting', 'period'],
  },
  draft: {
    title: 'Remplir un brouillon de facture',
    steps: [
      'Vérifie le type et la date de facture, puis choisis le tiers. Pour un achat, renseigne la référence fournisseur. Ajoute une échéance si nécessaire.',
      'Pour chaque ligne, renseigne le libellé, la quantité, le prix unitaire HT, le compte et la taxe adaptée. Utilise Ajouter une ligne pour saisir plusieurs articles ou prestations.',
      'Clique sur Enregistrer le brouillon. Easy Compta calcule les montants et ouvre le détail pour que tu puisses contrôler le résultat avant de comptabiliser.',
    ],
    related: ['contacts', 'posting', 'mecef'],
  },
  posting: {
    title: 'Vérifier et comptabiliser une facture',
    steps: [
      'Dans le détail du document, vérifie le tiers, la date, les lignes et le montant total.',
      'Si la facture est en brouillon, clique sur Simuler la comptabilisation. Vérifie le compte, le débit et le crédit de chaque ligne proposée.',
      'Clique sur Confirmer la comptabilisation pour inscrire les écritures au journal. Consulte ensuite Journal sur la période de la facture.',
    ],
    related: ['ledger', 'mecef'],
  },
  bank: {
    title: 'Lire les mouvements bancaires',
    steps: [
      'Ouvre Banque et vérifie quels comptes figurent dans le dossier. Choisis les dates pour afficher les opérations importées.',
      'Utilise À rapprocher pour repérer les mouvements en attente de rapprochement et Rapprochées pour consulter les opérations déjà traitées.',
      'Pour importer des mouvements, ouvre Intégrations → Synchronisation bancaire si le connecteur est configuré.',
    ],
    related: ['bank-sync', 'period'],
  },
  ledger: {
    title: 'Consulter le journal comptable',
    steps: [
      'Ouvre Journal et sélectionne la période de l’écriture. Repère la date, le code du journal, le compte et le libellé.',
      'Consulte le débit et le crédit pour vérifier comment l’écriture a été comptabilisée. Utilise CSV de la vue pour récupérer les lignes affichées.',
      'Pour une synthèse des mouvements et des soldes par compte, ouvre Balance sur la même période.',
    ],
    related: ['posting', 'reports', 'period'],
  },
  reports: {
    title: 'Lire la balance générale',
    steps: [
      'Ouvre Balance et vérifie la période. Les colonnes Débit et Crédit présentent les mouvements par compte, et Solde de clôture le solde en fin de période.',
      'Lis les totaux de débit et de crédit sous la liste lorsqu’ils sont affichés. Pour examiner le détail d’un montant, consulte Journal sur les mêmes dates.',
    ],
    related: ['ledger', 'period'],
  },
  tax: {
    title: 'Contrôler les cases de la déclaration',
    steps: [
      'Dans Fiscalité, choisis les dates de déclaration prévues pour ton entreprise. Lis les cases calculées à partir du journal de cette période.',
      'Contrôle les montants avec les écritures comptabilisées. Si un dépôt est déjà enregistré, Écart avec le journal actuel indique que les données ont changé depuis la préparation.',
      'Pour figer les cases puis, si le service le permet, transmettre la déclaration, ouvre Intégrations → Transmission des déclarations.',
    ],
    related: ['tax-filing', 'ledger', 'period'],
  },
  integrations: {
    title: 'Utiliser les services et connecteurs',
    steps: [
      'Ouvre Intégrations et repère le service dont tu as besoin. Chaque carte indique si le connecteur est configuré.',
      'Lorsqu’une action dépend d’un connecteur indisponible, contacte l’administrateur de ton instance. Pour un dossier béninois, la carte e-MECeF indique l’accès à la machine de test depuis Ventes.',
    ],
    related: ['bank-sync', 'e-invoice', 'mecef', 'tax-filing', 'assistant'],
  },
  'bank-sync': {
    title: 'Synchroniser un relevé bancaire',
    steps: [
      'Dans Intégrations → Synchronisation bancaire, choisis le compte et renseigne les dates à importer.',
      'Clique sur Synchroniser. Le résultat distingue les lignes importées et celles déjà connues. Si aucun relevé n’est disponible, vérifie les dates et le compte sélectionné.',
      'Ouvre Banque sur la même période pour contrôler les mouvements reçus et repérer ceux à rapprocher.',
    ],
    related: ['bank', 'period'],
  },
  'e-invoice': {
    title: 'Générer et transmettre une facture électronique',
    steps: [
      'Si la carte Facturation électronique est proposée pour ton dossier, choisis une facture de vente. Si elle manque, affine les dates dans la période commune, par exemple depuis Ventes.',
      'Clique sur Générer le fichier. Consulte les anomalies éventuellement signalées avant l’envoi.',
      'Si le prestataire est configuré, clique sur Transmettre, valide la demande, puis utilise Actualiser le statut pour consulter sa réponse.',
    ],
    related: ['sales', 'mecef'],
  },
  'tax-filing': {
    title: 'Préparer et transmettre une déclaration',
    steps: [
      'Vérifie les cases dans Fiscalité, puis sélectionne les mêmes dates dans la carte Transmission des déclarations.',
      'Clique sur Préparer pour figer les montants destinés au dépôt. Vérifie que la préparation correspond à la période voulue.',
      'Si le connecteur est actif, clique sur Transmettre et confirme l’envoi. Utilise Actualiser le statut pour suivre la réponse du service.',
    ],
    related: ['tax', 'period'],
  },
  assistant: {
    title: 'Poser une question à l’assistant IA',
    steps: [
      'La carte Assistant comptable IA utilise la période du tableau de bord. Vérifie les dates, puis pose une question, par exemple « Quel est le résultat net de la période ? »',
      'L’assistant consulte les chiffres agrégés et les cases de déclaration en lecture seule. Le modèle configuré reçoit ta question et le résultat des lectures qu’il demande.',
      'Recoupe sa réponse avec les écrans du dossier avant de t’en servir pour une décision ou une déclaration.',
    ],
    related: ['dashboard', 'tax'],
  },
  mecef: {
    title: 'Préparer une facture normalisée e-MECeF au Bénin',
    intro: 'Ce parcours utilise la machine de test de la DGI. Utilise le dossier de recette configuré et des données fictives.',
    steps: [
      'Depuis Ventes, ouvre une facture comptabilisée en FCFA, puis clique sur Facture normalisée e-MECeF. Le dossier fournit l’identité de l’entreprise émettrice, associée à l’IFU de la machine de test. Le contact représente le client.',
      'Choisis Vente locale (FV) ou Exportation (EV). Vérifie le groupe de taxation de chaque article, même si une valeur est proposée.',
      'Renseigne les modes et montants de paiement. Utilise Crédit pour un montant restant dû et répartis les montants entre les modes utilisés. La somme doit correspondre au total de la facture.',
      'Clique sur Demander les totaux à e-MECeF. Contrôle le retour de la DGI avant de certifier.',
    ],
    related: ['mecef-tax', 'mecef-check', 'mecef-certified'],
  },
  'mecef-tax': {
    title: 'e-MECeF · Groupes, TVA, AIB et taxes spécifiques',
    steps: [
      'Sélectionne le groupe qui correspond au traitement fiscal de l’article. A désigne l’exonération, B les articles taxables, C l’exportation, D le régime d’exception, E la TPS et F est réservé. Vérifie la cohérence avec la TVA comptabilisée et le référentiel de la machine.',
      'Pour l’AIB, comptabilise d’abord le prélèvement sur une ligne dédiée selon le paramétrage du dossier. En recette, marque cette ligne Ligne d’AIB et choisis le groupe AIB A ou B applicable.',
      'Pour une taxe spécifique, marque la ligne dédiée comme Taxe spécifique d’un article et choisis l’article auquel la rattacher. Le montant comptabilisé doit correspondre à la quantité totale de l’article.',
      'Pour la taxe de séjour, l’option Taxe de séjour facturée en article est disponible en recette. Fais valider ce traitement avec la DGI sur le cas 11 de l’auto-déclaration.',
    ],
    related: ['mecef', 'mecef-check'],
  },
  'mecef-check': {
    title: 'e-MECeF · Contrôler, certifier ou reprendre une demande',
    steps: [
      'Lorsque la DGI renvoie l’UID, vérifie le TTC, la TVA, l’AIB et la taxe spécifique. Si un écart apparaît, clique sur Annuler la demande et corrige le dossier avant de recommencer.',
      'Si tout concorde, clique sur Certifier la facture de test. Le délai indiqué par la DGI pour finaliser une demande est d’environ deux minutes.',
      'Si l’état est incertain, utilise Vérifier auprès de la DGI. Rapproche la demande uniquement si l’UID correspond bien au document. Si les totaux initiaux manquent, annule la demande rapprochée avant de recommencer.',
      'Si la demande a disparu des demandes en attente, recherche son résultat dans l’espace DGI avant toute nouvelle tentative.',
    ],
    related: ['mecef-tax', 'mecef-certified'],
  },
  'mecef-certified': {
    title: 'e-MECeF · Télécharger le PDF ou créer un avoir',
    steps: [
      'Sur une facture certifiée par la machine de test, clique sur Télécharger le PDF avec QR. Vérifie le nom et l’IFU de l’émetteur, le client, les articles, les montants et le code MECeF/DGI.',
      'Pour un avoir intégral, utilise Créer un avoir intégral depuis la vente certifiée. Le bouton comptabilise l’avoir dans le dossier. Ouvre ensuite son parcours e-MECeF pour le certifier à son tour.',
      'L’avoir reprend la référence MECeF/DGI d’origine. Une vente locale (FV) donne un avoir FA, et une exportation (EV) un avoir EA.',
    ],
    related: ['mecef', 'mecef-check'],
  },
  subscription: {
    title: 'Payer ou renouveler un abonnement avec FedaPay',
    steps: [
      'Ouvre Abonnement pour voir la date de fin de l’essai ou de l’accès payé. Choisis le mois ou l’année. L’année donne 12 mois d’accès au prix de 10 mensualités.',
      'Vérifie le montant affiché, puis termine le paiement sur FedaPay. Au retour, consulte l’Historique des paiements. Si le paiement reste en attente, clique sur Vérifier avant de relancer un paiement.',
      'L’accès est prolongé une fois le paiement confirmé. Après expiration de l’essai ou de l’abonnement, connecte-toi au même compte pour renouveler et retrouver ton dossier.',
    ],
    related: ['account'],
  },
  pricing: {
    title: 'Modifier le tarif des nouvelles souscriptions',
    steps: [
      'Avec un compte administrateur, ouvre Tarification et renseigne le prix mensuel en francs CFA.',
      'Vérifie l’aperçu du prix annuel. Il est calculé automatiquement à dix fois le montant mensuel, avec deux mois offerts.',
      'Enregistre le nouveau tarif. Consulte Abonnement pour vérifier les montants proposés aux prochains paiements. Les accès déjà payés conservent leur échéance.',
    ],
    related: ['subscription'],
  },
};
