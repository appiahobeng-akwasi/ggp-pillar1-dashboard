import { trainingRefresh } from './training-refresh';
// Le guide, en français tel qu'on l'écrit en RDC (décision 165 ; glossaire dans docs/08 v0.8).
// Page pour page, la même chose que content.ts. Les mots en gras sont ceux de l'écran : ils
// viennent du catalogue src/i18n/fr.json ; quand l'écran change, changez-les ici aussi.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appIcon, cols, fig, flow, h2, installCards, lead, list, note, p, row, steps, table, who, type Page } from './layout';
import { HERE } from './lib';

// Le seuil vient de l'ensemble de règles, jamais du texte (CLAUDE.md, règle 3).
const PASS = (JSON.parse(readFileSync(join(HERE, '..', '..', '..', '..', 'rules', 'dq_rules.v1.json'), 'utf8')) as { pass_rule: { quality_score_min: number } }).pass_rule.quality_score_min;
if (typeof PASS !== 'number') throw new Error("L'ensemble de règles n'a pas de seuil.");

const TOUS = 'Tout le monde';
const PROPOSENT = ['Administrateurs du programme', 'Responsables de réforme et points focaux, pour leurs réformes'];
const ENREGISTRENT = ['Administrateurs du programme', 'Responsables de réforme, pour leurs réformes'];
const ADMINS = 'Administrateurs du programme';
const PERSONNEL = 'Personnel du programme';

const P1 = 'Partie 1 · Se connecter';
const P2 = "Partie 2 · S'orienter";
const P3 = 'Partie 3 · Tenir ses éléments à jour';
const P4 = 'Partie 4 · Approuver';
const P5 = 'Partie 5 · Lire les vues';
const P6 = 'Partie 6 · Ajouter des éléments';
const P7 = 'Partie 7 · Le Secrétariat';
const P8 = 'Partie 8 · Votre compte et l’aide';
const P9 = 'Partie 9 · Les administrateurs';
const P10 = 'Partie 10 · Références';

export function pages(): Page[] {
  return trainingRefresh([
    {
      part: 'Avant de commencer',
      title: 'À propos de ce guide',
      blocks: [
        lead("Ce guide vous fait parcourir tout le tableau de bord, écran par écran. Suivez-le depuis le début le premier jour, ou allez directement à la tâche qui vous concerne."),
        h2('À quoi sert le tableau de bord'),
        p(
          "Le tableau de bord suit les trois domaines de réforme de la Composante 1 du Programme de croissance verte : <b>RA1 Finance agricole</b>, <b>RA2 Assurance agricole</b> et <b>RA3 Professionnalisation des chaînes de valeur agricoles</b>. Pour chaque réforme, il montre les axes de travail, les instruments de réforme en préparation (loi, décret, arrêté ministériel, norme, cadre), leurs activités et jalons, ainsi que les risques, décisions, preuves et indicateurs qui les entourent.",
        ),
        p("Il appuie les revues du programme. Il ne prend pas de décisions : ce sont les responsables du programme et les organes de gouvernance qui décident."),
        h2('Comment lire une page de ce guide'),
        cols(
          list([
            "Chaque page traite d'une tâche et montre l'écran réel.",
            "Un <b>numéro orange</b> sur un écran signale un élément à regarder ou à sélectionner. La liste sous l'image dit ce qu'est chaque numéro.",
            "Les mots en <b>gras</b> sont ceux de l'écran : un bouton, un menu ou un champ.",
            "La ligne <i>Qui peut le faire</i> nomme les rôles concernés. Si un bouton n'apparaît pas sur votre écran, votre rôle n'a pas cette tâche.",
          ]),
          note(
            'À propos des écrans',
            "<p>Les écrans montrent les données du programme telles que révisées le 18 novembre 2026. Les identifiants et les dates de cette révision sont provisoires. Les noms des éléments (jalons, instruments) sont encore en anglais dans les données.</p><p>Les personnes sont des comptes de démonstration créés pour ce guide (Point focal (démo), Responsable de réforme (démo), Administrateur (démo), etc.). Les mises à jour qu'elles saisissent sont des exemples, pas des faits du programme.</p>",
          ),
        ),
        h2('Une règle à retenir'),
        flow([
          ['Vous envoyez', "Une modification, ou une confirmation que rien n'a changé."],
          ['Les contrôles passent', `Les points rouges doivent être corrigés. Les points orange font baisser la note. Il faut ${PASS} sur 100.`],
          ['Une autre personne approuve', "Elle approuve, ou renvoie avec une note. Jamais votre propre envoi."],
          ['Le tableau de bord change', "Seulement à ce moment-là. Avant, rien ne change."],
        ]),
        p("Toute modification suit ces quatre étapes, qu'elle soit saisie à l'écran, importée dans un classeur ou saisie pour quelqu'un d'autre."),
      ],
    },

    // ---- Partie 1 ---------------------------------------------------------------------------------
    {
      part: P1,
      title: 'Se connecter avec un lien envoyé par e-mail',
      blocks: [
        lead("Il n'y a pas de mot de passe. Vous demandez un lien, et le lien vous connecte."),
        who(TOUS),
        fig('01-sign-in', 'La page de connexion.', {
          legend: [
            ['EN | FR.', "Choisissez l'anglais ou le français avant de commencer. La lune à côté passe la page en mode sombre."],
            ['Adresse e-mail.', "Saisissez l'adresse enregistrée pour vous par le programme. Tout service convient : Gmail, Yahoo, Outlook ou une adresse professionnelle."],
            ["M'envoyer un lien de connexion.", 'Le tableau de bord vous envoie un lien par e-mail.'],
          ],
        }),
        steps(["Ouvrez le tableau de bord et saisissez votre adresse e-mail.", "Sélectionnez <b>M'envoyer un lien de connexion</b>.", "Ouvrez votre messagerie. La page suivante montre quoi faire."]),
        note(
          'Seules les adresses enregistrées fonctionnent',
          "Si la page indique que votre adresse n'est pas enregistrée, demandez à l'administrateur du programme de vous ajouter, ou utilisez l'adresse qu'il a enregistrée. Une adresse personnelle convient si c'est celle-là qui est enregistrée.",
        ),
      ],
    },
    {
      part: P1,
      title: 'Ouvrir l’e-mail et terminer la connexion',
      blocks: [
        lead("L'e-mail s'intitule « Votre lien de connexion ». Il est rédigé en anglais et en français."),
        row(
          fig('02-sign-in-email', "L'e-mail de connexion.", { legend: [['Se connecter.', "Sélectionnez-le. Vous pouvez ouvrir l'e-mail sur votre téléphone, même si vous l'avez demandé sur un ordinateur."]], one: true }),
          fig('03-sign-in-confirm', "La page que l'e-mail ouvre.", { legend: [['Se connecter.', "Sélectionnez-le encore une fois. Cette deuxième étape empêche les logiciels de sécurité des messageries d'utiliser votre lien avant vous."]], one: true }),
        ),
        h2('Bon à savoir'),
        list([
          "Le lien ne fonctionne <b>qu'une fois</b> et dure <b>une heure</b>. S'il a expiré, demandez-en un nouveau et ouvrez l'e-mail le plus récent.",
          "Pas d'e-mail endéans cinq minutes ? Regardez dans les courriers indésirables, puis vérifiez l'adresse saisie.",
          "Pour partir, ouvrez le menu sous vos initiales et sélectionnez <b>Se déconnecter</b>. Faites-le sur tout ordinateur partagé.",
          "Sans utilisation pendant 14 jours, vous êtes déconnecté(e) et un nouveau lien vous est demandé. Les administrateurs le sont après 24 heures.",
        ]),
        note('Gardez le lien pour vous', "Un lien de connexion est personnel. Ne le transférez pas et ne le publiez pas dans un groupe."),
      ],
    },
    {
      part: P1,
      title: 'Administrateurs : la deuxième étape',
      blocks: [
        lead("Les administrateurs du programme et les super-administrateurs confirment aussi avec une application d'authentification sur leur téléphone, par exemple Google Authenticator ou Microsoft Authenticator."),
        who(ADMINS, 'Super-administrateurs'),
        fig('04-sign-in-mfa', "La première fois, le tableau de bord vous demande de configurer votre application d'authentification.", {
          w: 86,
          legend: [['Commencer la configuration.', "Affiche un code à scanner avec l'application, et une clé à saisir si vous ne pouvez pas scanner."]],
          one: true,
        }),
        cols(
          h2('La première fois') + steps(['Sélectionnez <b>Commencer la configuration</b>.', "Scannez le code avec votre application d'authentification, ou saisissez la clé affichée.", "Saisissez le code à 6 chiffres affiché par l'application."]),
          h2('Les fois suivantes') + steps(["Connectez-vous avec le lien reçu par e-mail, comme d'habitude.", "Saisissez le code à 6 chiffres le plus récent de l'application."]),
        ),
        note(
          'Si un code est refusé',
          "Attendez le code suivant : ils changent toutes les 30 secondes. Vérifiez que votre téléphone règle son heure automatiquement. Téléphone perdu ? Demandez à un super-administrateur de réinitialiser votre application d'authentification ; vous en configurerez une nouvelle à la prochaine connexion. Tant que cette étape n'est pas terminée, vous ne voyez aucune donnée.",
        ),
      ],
    },

    // ---- Partie 2 ---------------------------------------------------------------------------------
    {
      part: P2,
      title: "L'écran : un menu à gauche, une barre en haut",
      blocks: [
        lead("Toutes les pages ont le même cadre. Apprenez-le une fois et vous trouverez tout."),
        fig('05-shell', 'Le cadre de chaque page, ici sur Mes éléments.', {
          legend: [
            ['Travail.', "Ce que vous faites : Mes éléments et, selon le rôle, Approbations, Importation groupée, Pour quelqu'un d'autre et Revues."],
            ['Vues.', 'Ce que vous lisez : Synthèse, Portefeuille, Parcours, Diagramme de Gantt, Liens, Risques, Suivi-évaluation et Décisions et actions.'],
            ['Recherche.', "Saisissez un identifiant comme MS-002, ou une partie d'un nom. Ctrl + K (Cmd + K sur Mac) ou / y mène directement."],
            ['EN | FR.', 'Change la langue. Votre choix est enregistré dans votre profil.'],
            ['Clair ou sombre.', 'La lune passe le site en mode sombre. Le soleil le remet en clair.'],
            ['Notifications.', 'La cloche. Un chiffre rouge indique combien vous n’en avez pas encore lu.'],
            ['Nouveau (+).', 'Tout ce que vous pouvez lancer : mettre à jour un élément, ajouter un élément et, selon le rôle, davantage.'],
            ['Aide (?).', 'Le guide court de votre rôle, les raccourcis clavier et les contrôles en clair.'],
            ['Vos initiales.', 'Mon compte, Ma qualité des données et Se déconnecter.'],
          ],
        }),
        p(
          "Sur tablette et ordinateur, une barre horizontale en haut permet de passer directement d’une vue à l’autre, tandis que le bouton tout à gauche masque ou affiche le menu complet. À chaque connexion, le tableau de bord s'ouvre en plein écran, menu masqué. Tant que vous êtes nouveau, une note <b>Premiers pas</b> guide votre démarrage ; les administrateurs ont aussi un groupe <b>Administration</b> en bas du menu.",
        ),
      ],
    },
    {
      part: P2,
      title: 'Les trois menus et la recherche',
      blocks: [
        row(fig('06-new-menu', 'Nouveau (+) : ce que vous pouvez lancer.'), fig('07-help-menu', 'Aide (?) : le guide et les raccourcis.'), fig('08-account-menu', 'Vos initiales : compte et déconnexion.')),
        p("Le menu <b>Nouveau</b> ne montre que ce que votre rôle peut lancer. Un point focal y voit deux entrées. Un responsable de réforme voit aussi <b>Ajouter un risque</b>, <b>Enregistrer une décision</b> et <b>Importer un classeur</b>. Un administrateur voit tout."),
        fig('45-search', 'Résultats de recherche pour « guarantee ».', {
          w: 78,
          legend: [
            ['La zone de recherche.', 'Saisissez, puis appuyez sur Entrée.'],
            ['Un résultat.', "Sélectionnez-le pour ouvrir l'élément. Chaque ligne indique le type d'élément et sa réforme."],
          ],
        }),
        h2('Raccourcis clavier'),
        table(['Touches', 'Effet'], [['Ctrl + K, ou /', 'Aller à la recherche'], ['J et K', 'Mise à jour suivante et précédente dans Approbations'], ['Ctrl + Entrée', 'Approuver la mise à jour ouverte'], ['Échap', 'Fermer le panneau ou le menu']], [30, 70]),
      ],
    },
    {
      part: P2,
      title: 'Anglais, mode sombre et téléphone',
      blocks: [
        row(
          fig('95-french', 'La même page en anglais.', { legend: [['EN | FR.', "Sélectionnez <b>EN</b>. La page se recharge en anglais et votre choix vous suit sur tous vos appareils."]], one: true }),
          fig('96-dark', 'Le mode sombre.', { legend: [['Lune ou soleil.', "Votre choix est conservé sur cet appareil pendant un an. Les pages imprimées et les e-mails restent toujours clairs."]], one: true }),
        ),
        p("Les dates s'affichent 14 nov. 2026, à l'heure de Kinshasa. À votre première visite, le site suit la langue de votre navigateur si c'est l'anglais ou le français."),
        h2('Sur un téléphone'),
        row(
          fig('92-phone', 'Mes éléments sur un téléphone.'),
          fig('94-phone-menu', 'Le menu, ouvert.'),
          list([
            "La barre en bas propose <b>Mes éléments</b>, <b>Approbations</b> (si vous approuvez), <b>Vues</b> et <b>Menu</b>.",
            "<b>Menu</b>, ou le bouton en haut à gauche, ouvre le menu de gauche en tiroir.",
            "La langue, le mode clair ou sombre et <b>Comment utiliser le tableau de bord</b> se trouvent sous vos initiales.",
            'Les tableaux deviennent des lignes empilées, et les étapes du parcours se lisent de haut en bas.',
            "Les pages sont légères exprès, pour s'ouvrir sur une connexion lente. Ce que vous saisissez reste sur le téléphone jusqu'à l'envoi.",
          ]),
        ),
      ],
    },
    {
      part: P2,
      title: 'Installer le tableau de bord comme une application',
      blocks: [
        who(TOUS),
        lead("Vous pouvez installer le tableau de bord comme une application. Il a alors sa propre icône sur l'écran d'accueil de votre téléphone ou dans la liste des applications de votre ordinateur, et s'ouvre dans sa propre fenêtre, sans la barre d'adresse du navigateur."),
        installCards([
          ['Téléphone ou tablette Android (Chrome)', ['Ouvrez le tableau de bord dans Chrome.', 'Ouvrez le menu (⋮) en haut à droite.', "Sélectionnez <b>Installer l'application</b> ou <b>Ajouter à l'écran d'accueil</b>, puis <b>Installer</b>."]],
          ['iPhone ou iPad (Safari)', ['Ouvrez le tableau de bord dans Safari.', 'Sélectionnez le bouton de partage : un carré avec une flèche.', "Sélectionnez <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>."]],
          ['Ordinateur (Chrome ou Edge)', ['Ouvrez le tableau de bord.', "Sélectionnez l'icône d'installation à droite de la barre d'adresse : un écran avec une flèche.", 'Sélectionnez <b>Installer</b>. Le tableau de bord s\'ouvre dans sa propre fenêtre et rejoint vos applications.']],
        ]),
        appIcon('GGP Component 1', "Voici l'icône que vous verrez. Ouvrez le tableau de bord à partir d'elle, comme toute autre application. La première fois, connectez-vous comme d'habitude."),
        h2('Ce qui ne change pas'),
        list([
          "C'est le même tableau de bord, à la même adresse, avec les mêmes données. Il n'y a rien à télécharger ni à mettre à jour : vous avez toujours la dernière version.",
          'Vous vous connectez toujours avec votre adresse e-mail, et chaque modification doit toujours être approuvée.',
          "Rien de ce que vous voyez dans le tableau de bord n'est conservé sur l'appareil. Sans connexion, une courte page indique que vous êtes hors ligne et propose de réessayer.",
          "Pour l'enlever, faites comme pour toute application : maintenez l'icône appuyée sur un téléphone, ou ouvrez le menu de l'application sur un ordinateur et choisissez de la désinstaller.",
        ]),
        note("Pas d'option d'installation ?", "Utilisez Chrome ou Edge sur un ordinateur ou un téléphone Android, ou Safari sur un iPhone ou un iPad. Certains ordinateurs de travail n'autorisent pas l'installation d'applications : gardez alors le tableau de bord en favori."),
      ],
    },

    // ---- Partie 3 ---------------------------------------------------------------------------------
    {
      part: P3,
      title: 'Mes éléments : ce dont vous êtes responsable',
      blocks: [
        lead("Commencez ici. Mes éléments liste les éléments ouverts que vous mettez à jour, les plus urgents d'abord."),
        who(TOUS),
        fig('10-my-items', 'Mes éléments, pour un point focal avec quatre éléments ouverts.', {
          legend: [
            ["L'anneau.", "Vos éléments par état : en retard, au point mort, en attente d'approbation et à jour. Le chiffre au centre indique combien vous attendent maintenant."],
            ['Quatre cases.', "En retard, échéance endéans 30 jours, au point mort et en attente d'approbation. Sélectionnez une case pour n'afficher que ces éléments ; sélectionnez-la encore pour tout afficher."],
            ['Un élément.', "Sa réforme, son nom et son identifiant, son statut, son échéance avec une barre du temps restant, son évaluation et la date de sa dernière confirmation. Sélectionnez-le pour l'ouvrir."],
          ],
          one: true,
        }),
        cols(
          h2('Les mots') + list(["<b>En retard :</b> échéance dépassée et pas terminé.", "<b>Au point mort :</b> personne ne l'a confirmé depuis plus de 30 jours.", "<b>En attente d'approbation :</b> envoyé, pas encore approuvé."]),
          h2("L'ordre") + p("Les éléments en retard d'abord, puis ceux au point mort, puis par échéance. La liste montre 20 éléments par page ; <b>Page suivante</b>, sous le tableau, montre la suite.") + p("Les responsables de réforme et les administrateurs ont aussi les onglets <b>Mes réformes</b> et <b>Exceptions</b>."),
        ),
      ],
    },
    {
      part: P3,
      title: 'Ouvrir un élément',
      blocks: [
        lead("Sélectionnez un élément. Il s'ouvre dans un panneau à droite, sans quitter la liste."),
        fig('11-side-panel', "Un élément ouvert dans le panneau latéral.", {
          legend: [
            ['Échéance.', 'La date, une barre du temps restant, et le nombre de jours restants ou de retard.'],
            ['Mettre à jour cet élément.', 'Ouvre la fiche de mise à jour, où vous modifiez ce qui a changé.'],
            ["Rien n'a changé.", "Confirme que l'élément est toujours exact, en une étape."],
            ['Actions.', "Ouvrir la fiche complète, voir l'élément dans son parcours et, pour les administrateurs, saisir une mise à jour pour quelqu'un d'autre."],
            ['Activité.', "Toutes les mises à jour envoyées pour l'élément, et qui les a approuvées ou renvoyées. Le responsable, les responsables de la réforme et les administrateurs voient cet onglet."],
          ],
        }),
        p("Sous les boutons, <b>Pièces jointes</b> liste les preuves liées à l'élément. Les preuves reprises des classeurs d'origine sont <b>En attente</b> jusqu'à ce qu'un fichier soit joint et validé. Fermez le panneau avec la croix ou la touche Échap."),
        note("Le responsable est une institution", "Les lecteurs voient l'institution responsable de l'élément. La personne nommée est celle qui le met à jour et reçoit les rappels."),
      ],
    },
    {
      part: P3,
      title: "La fiche de mise à jour : ce que dit l'élément aujourd'hui",
      blocks: [
        lead("La fiche s'ouvre sur sa propre page, sans le menu, pour que vous restiez concentré(e). La croix en haut à droite vous ramène en arrière."),
        who(...PROPOSENT),
        fig('12-update-card-head', "Le haut de la fiche de mise à jour du jalon MS-002.", {
          w: 86,
          legend: [
            ['Institution responsable.', "L’institution responsable. Saisissez un nom, un sigle ou un type pour voir les suggestions du registre, ou une autre organisation. Un champ vide hérite de l’instrument ou de l’axe ; la fiche indique la source."],
            ['Personne chargée des mises à jour.', 'La personne nommée. Les responsables de réforme et les administrateurs peuvent la changer.'],
            ['Preuves.', "Ce qui est lié à l'élément aujourd'hui."],
          ],
          one: true,
        }),
        p('Sous ces informations, les champs sont rangés en sections que vous pouvez replier :'),
        table(
          ['Section', 'Contenu'],
          [
            ['Nom et détails', "Le nom, le type, l'étape du parcours et s'il s'agit d'une étape de décision. Fermée tant que vous ne l'ouvrez pas."],
            ['Qui est responsable', "L'institution responsable et la personne chargée des mises à jour."],
            ['Statut et dates', "Le statut, une nouvelle date prévue et la date d'achèvement."],
            ['Modifier la date prévue', 'Seulement quand le plan lui-même doit bouger. Il faut une raison.'],
            ['Prochaine action et blocages', 'Ce qui vient ensuite, ce qui bloque, et un commentaire.'],
            ['Preuves', "Les critères d'acceptation, la confiance dans la preuve, et les fichiers."],
          ],
          [30, 70],
        ),
      ],
    },
    {
      part: P3,
      title: 'Modifier ce qui a changé',
      blocks: [
        lead('Ne modifiez que ce qui est différent. La fiche vérifie votre mise à jour au fur et à mesure.'),
        fig('13-update-card-form', 'Statut passé à « À risque », avec une nouvelle date prévue.', {
          w: 86,
          legend: [
            ['Les pastilles.', `Une par champ. Vert, c'est bon ; orange fait baisser la note ; rouge doit être corrigé. La ligne au-dessus donne votre note provisoire : il faut ${PASS}.`],
            ['Statut et dates.', "Choisissez le statut. Si l'élément sera en retard, donnez une <b>Nouvelle date prévue</b>."],
            ['Envoyer pour approbation.', 'Toujours à portée de main en bas de la page.'],
            ["Rien n'a changé.", "Utilisez-le plutôt si l'élément est toujours exact."],
          ],
        }),
        h2('Date prévue et nouvelle date'),
        p("La <b>date prévue</b> est le plan. La <b>nouvelle date prévue</b> est votre prévision. La plupart du temps, vous changez la prévision. N'ouvrez <b>Modifier la date prévue</b> que si le plan lui-même bouge, et dites pourquoi et ce que cela touche. La date d'origine n'est jamais perdue."),
        note("Un élément en retard ne peut pas rester « dans les délais »", "Si l'échéance est dépassée, changez le statut (par exemple « En retard »), donnez une nouvelle date prévue et dites ce qui bloque. La fiche ne l'enverra pas tel quel."),
      ],
    },
    {
      part: P3,
      title: 'Prochaine action, blocages et preuves',
      blocks: [
        fig('14-update-card-evidence', 'La moitié inférieure de la fiche de mise à jour.', {
          w: 88,
          legend: [
            ['Prochaine action.', "Dites ce qui sera fait, par qui et pour quand. « Poursuivre le travail » n'aide personne."],
            ['Ce qui bloque ou retarde.', "Donnez assez d'éléments pour que l'approbateur puisse agir. Laissez vide si rien ne bloque."],
            ["Critères d'acceptation.", "Ce qui doit être vrai pour que l'élément soit terminé. Attendus pour les instruments et pour les jalons qui sont des étapes de décision."],
            ['Joindre un fichier.', 'Prenez une photo ou choisissez un fichier : PDF, JPG, PNG, Word ou Excel, jusqu’à 10 Mo.'],
          ],
        }),
        h2('Joindre une preuve'),
        cols(
          list(["Donnez à chaque fichier un titre clair, son type, la date du document et l'institution d'où il vient.", "Les photos sont réduites sur le téléphone avant l'envoi, pour économiser les données.", "Sur une connexion faible, l'envoi reprend là où il s'est arrêté."]),
          list(["Un élément marqué <b>Terminé</b> doit avoir une preuve et sa date d'achèvement.", 'Les fichiers Word ou Excel contenant des macros sont refusés.', "N'envoyez ni mots de passe, ni pièces d'identité, ni données personnelles sans rapport."]),
        ),
        p("Les preuves sont privées. Elles s'ouvrent par un lien valable une minute, pour les personnes autorisées à les voir."),
      ],
    },
    {
      part: P3,
      title: 'Envoyer pour approbation',
      blocks: [
        lead("Sélectionnez <b>Envoyer pour approbation</b>. Les contrôles repassent sur le serveur, et la mise à jour part chez un approbateur."),
        fig('15-update-sent', 'La mise à jour est envoyée.', { w: 84, legend: [['Envoyé pour approbation.', "Vous recevez une notification quand elle est approuvée ou renvoyée. Rien ne change sur le tableau de bord d'ici là."]], one: true }),
        h2('Ce qui se passe ensuite'),
        flow([
          ['Vous avez envoyé', "Elle apparaît <b>En attente d'approbation</b> dans Mes éléments."],
          ['Les contrôles sont passés', `Aucun point rouge et une note d'au moins ${PASS}.`],
          ['Un approbateur la lit', 'Un responsable de réforme qui approuve pour la réforme, ou un administrateur du programme.'],
          ['Approuvée ou renvoyée', "Approuvée : le tableau de bord change. Renvoyée : vous recevez la note de l'approbateur."],
        ]),
        list([
          "Ce que vous saisissez reste sur votre téléphone ou ordinateur jusqu'à l'envoi. Une coupure de connexion ou une page fermée ne fait rien perdre.",
          "Si la connexion tombe pendant l'envoi, la fiche réessaie d'elle-même.",
          "Si la mise à jour d'une autre personne sur le même élément est approuvée avant la vôtre, la vôtre vous est renvoyée pour que vous la compariez à la nouvelle version.",
        ]),
      ],
    },
    {
      part: P3,
      title: 'Quand les contrôles arrêtent votre mise à jour',
      blocks: [
        lead("Un avertissement peut signaler les détails manquants : <b>Compléter</b> retourne aux champs ; <b>Envoyer quand même</b> ne contourne pas les contrôles. Un refus indique <b>Pas encore envoyé</b> et les corrections nécessaires."),
        fig('16-update-stopped', "Un élément marqué « Terminé » sans date d'achèvement ni preuve.", {
          w: 88,
          legend: [
            ['Pas encore envoyé.', `Le bandeau donne la note et les constats bloquants : il faut ${PASS} et corriger les points rouges.`],
            ['Ce qu’il faut corriger.', "En clair. Ici : joindre la preuve et donner la date d'achèvement."],
            ['Une pastille orange.', "Un point qui fait baisser la note sans arrêter l'envoi. Ici, le jalon n'a pas de critères d'acceptation."],
          ],
          one: true,
        }),
        cols(
          h2('Les points rouges') + p("Ils doivent être corrigés avant l'envoi. Corrigez-les et sélectionnez de nouveau <b>Envoyer pour approbation</b>."),
          h2('Les points orange') + p(`Ils font baisser la note de qualité. Plusieurs ensemble peuvent la faire passer sous ${PASS}, et la mise à jour n'est alors pas envoyée.`),
        ),
        note('Pour lire un contrôle en clair', "Sélectionnez <b>?</b> en haut, puis <b>Tous les contrôles, en clair</b>. Un numéro de règle affiché n'importe où dans le tableau de bord, comme B09, ouvre ce contrôle. <b>Ma qualité des données</b>, sous vos initiales, montre les contrôles qui arrêtent le plus vos propres mises à jour."),
      ],
    },
    {
      part: P3,
      title: "Rien n'a changé ? Confirmez-le",
      blocks: [
        lead("Si un élément est toujours exact, dites-le. C'est une seule étape, et l'élément ne paraît plus au point mort."),
        row(
          fig('17-nothing-changed', "Après « Rien n'a changé ».", { legend: [['Envoyé pour approbation.', "Une confirmation part chez l'approbateur comme toute mise à jour."]], one: true }),
          h2('Comment') + steps(["Ouvrez l'élément depuis <b>Mes éléments</b>.", "Sélectionnez <b>Rien n'a changé : confirmer que c'est toujours exact</b>, dans le panneau ou sur la fiche."]) + p("N'inventez pas de changement pour qu'un élément paraisse à jour. La confirmation est la mise à jour honnête."),
        ),
        fig('18-my-items-waiting', 'Mes éléments après une mise à jour, une confirmation et une mise à jour arrêtée par les contrôles.', {
          w: 72,
          legend: [
            ['À traiter.', "Ce qui vous attend, avec un bouton pour chaque chose. Ici, les contrôles ont arrêté une mise à jour : sélectionnez <b>Corriger</b>."],
            ["En attente d'approbation.", "Deux éléments sont chez l'approbateur."],
            ["En attente d'approbation (étiquette).", "L'étiquette sur chaque élément envoyé."],
          ],
          one: true,
        }),
      ],
    },
    {
      part: P3,
      title: 'Quand une mise à jour vous revient',
      blocks: [
        lead("Un approbateur ne peut pas modifier votre mise à jour. S'il faut corriger quelque chose, il vous la renvoie avec une note."),
        row(
          fig('24-my-items-returned', 'Mes éléments après un renvoi.', { legend: [['La cloche.', 'Un chiffre rouge : vous avez des notifications à lire.'], ['À traiter.', '<b>Mises à jour qui vous ont été renvoyées</b>. Sélectionnez <b>Corriger</b>.']], one: true }),
          fig('25-update-returned', "La fiche affiche la note de l'approbateur.", { legend: [['Renvoyé pour modification.', "La note, dans les mots de l'approbateur."], ['Envoyer pour approbation.', 'Corrigez ce que demande la note, puis renvoyez.']], one: true }),
        ),
        fig('26-notices', 'Notifications : une mise à jour approuvée, une renvoyée.', { w: 82 }),
        h2('Ce qui vous envoie une notification'),
        cols(
          list(['Votre mise à jour est approuvée ou renvoyée.', 'Une mise à jour attend votre approbation.', 'Un élément arrive à échéance dans 3 jours.', 'Un élément a 1, 7 ou 14 jours de retard.']),
          list("Un élément n'a pas été confirmé depuis 30 jours, puis chaque semaine.|Un risque dont vous êtes responsable a dépassé sa date de revue.|Chaque lundi, un résumé de vos éléments ouverts.".split('|')),
        ),
        p("Les rappels arrivent aussi par e-mail quand l'administrateur a activé l'e-mail : au plus un par jour. Pour arrêter l'e-mail quotidien, ouvrez <b>Mon compte</b>."),
      ],
    },

    // ---- Partie 4 ---------------------------------------------------------------------------------
    {
      part: P4,
      title: 'Approbations : ce qui vous attend',
      blocks: [
        lead("Approbations liste les mises à jour que vous pouvez approuver. Jamais les vôtres, ni celles saisies pour vous."),
        who(ADMINS, 'Responsables de réforme qui approuvent pour la réforme', "Chargé(e)s de suivi-évaluation, pour les valeurs d'indicateurs"),
        fig('20-approvals', 'Approbations pour le responsable de la réforme RA1.', {
          legend: [
            ['Approbations.', 'Le chiffre rouge indique combien de mises à jour vous attendent.'],
            ['La liste.', "Regroupée par expéditeur, les plus anciennes d'abord. Chaque ligne montre l'élément, sa réforme, comment il a été envoyé et depuis combien de temps il attend."],
            ['Mises à jour à examiner.', '<b>Commencer par la plus ancienne</b> ouvre la première.'],
            ['Confirmations.', "Les confirmations « rien n'a changé » peuvent être approuvées ensemble."],
          ],
        }),
        note("Rien n'est approuvé automatiquement", "Les contrôles disent seulement ce qu'ils ont trouvé. Une personne décide toujours. Un délai d'attente passe au rouge après une semaine."),
        h2('À vérifier avant d’approuver'),
        list(["La modification correspond-elle à ce que vous savez de l'élément ?", 'La prochaine action est-elle précise, avec une date ?', "S'il est marqué terminé, la preuve le montre-t-elle ?", 'Est-ce dans la réforme dont vous avez la charge ?']),
      ],
    },
    {
      part: P4,
      title: 'Lire une mise à jour',
      blocks: [
        lead('Ouvrez une mise à jour dans la liste. Le centre de la page dit ce qui changerait.'),
        fig('21-approval-detail', 'Une mise à jour du jalon MS-002, prête à être décidée.', {
          legend: [
            ['Les contrôles.', "Vert s'ils sont passés, orange s'il y a des points à regarder, rouge s'il y a un problème. La note de qualité est affichée."],
            ['Ce qui changerait.', 'Chaque champ, avec sa valeur actuelle et la valeur proposée. Un nouvel élément montre toutes ses valeurs.'],
            ['Fichiers.', "La preuve, la preuve d'instruction ou le fichier importé d'origine. <b>Afficher l'aperçu</b> ne charge une photo que si vous le demandez, pour économiser les données."],
            ['La barre de décision.', 'Renvoyer pour modification, Ajouter une note, Approuver. Les flèches passent à la mise à jour précédente ou suivante.'],
          ],
        }),
        p("La ligne sous le titre dit qui a envoyé la mise à jour, quand et comment : la fiche de mise à jour, une importation groupée, ou une saisie pour quelqu'un d'autre."),
        note("Le tableau de bord revérifie quand vous approuvez", "Si l'élément a changé après l'envoi, le tableau de bord dit ce qui a changé et n'approuve rien. Renvoyez alors la mise à jour pour qu'elle soit refaite."),
      ],
    },
    {
      part: P4,
      title: 'Approuver, ou renvoyer avec une note',
      blocks: [
        row(
          fig('22-approval-return', 'Renvoyer une mise à jour.', {
            legend: [['Ce qu’il faut corriger.', 'Obligatoire. Écrivez simplement ce qu’il faut changer.'], ['Renvoyer avec cette note.', "L'expéditeur est prévenu, avec votre note."], ['Approuver.', 'Ou Ctrl + Entrée. <b>Ajouter une note</b> d’abord si vous le souhaitez.']],
            one: true,
          }),
          h2('Pour approuver') +
            steps(['Lisez <b>Ce qui changerait</b> et ouvrez les fichiers.', "Sélectionnez <b>Approuver</b>. La modification est appliquée et l'expéditeur reçoit une notification.", 'La mise à jour suivante s’ouvre aussitôt.']) +
            h2('Pour renvoyer') +
            steps(['Sélectionnez <b>Renvoyer pour modification</b>.', 'Écrivez ce qu’il faut corriger.', 'Sélectionnez <b>Renvoyer avec cette note</b>.']),
        ),
        fig('23-approval-confirmations', 'Approuver des confirmations ensemble.', {
          w: 84,
          legend: [['Confirmations.', "L'onglet des confirmations « rien n'a changé »."], ['La liste.', "Chacune dit que son élément est toujours exact. Décochez celles que vous voulez d'abord ouvrir."], ['Approuver les confirmations sélectionnées.', 'Approuve en une fois toutes celles qui sont cochées.']],
          one: true,
        }),
        p("Les super-administrateurs n'approuvent qu'en cas d'urgence : ouvrez <b>Note et accès d'urgence</b>, cochez l'accès d'urgence et donnez une raison. La raison est enregistrée."),
      ],
    },

    // ---- Partie 5 ---------------------------------------------------------------------------------
    {
      part: P5,
      title: 'Synthèse : où en est le programme',
      blocks: [
        lead("La Synthèse est la vue d'ensemble. Elle répond à trois questions : qu'est-ce qui a avancé, qu'est-ce qui est en retard, et qu'est-ce qui demande une décision ?"),
        who(TOUS),
        fig('30-executive', 'Le haut de la Synthèse.', {
          w: 86,
          legend: [
            ['Dernière mise à jour confirmée.', "Le dernier jour où quelqu'un a confirmé un jalon ou fait approuver une mise à jour. Ce n'est pas la date du jour."],
            ['Filtres.', "Réforme, axe de travail, étape de la réforme, statut des jalons, institution responsable et période de rapportage. Sélectionnez <b>Appliquer</b>. Ils changent tout ce qui suit."],
            ['Les cases.', "Réformes suivies, risques élevés ouverts, jalons à échéance endéans 30 jours, jalons en retard, décisions en attente, et l'avancement global en anneau. Sélectionnez une case pour aller à ses éléments."],
            ['Avancement des réformes.', "Une ligne par réforme : son évaluation, la part des jalons achevés, sa place sur les sept étapes du parcours, et un lien vers son parcours."],
          ],
        }),
        note("Ce que veulent dire les chiffres", "<p>L'<b>avancement</b> est le nombre de jalons achevés divisé par le nombre de jalons comptés. Chaque jalon compte autant. Un <b>risque élevé</b> a une cotation de 15 ou plus (probabilité fois impact) et n'est pas clos. Une évaluation verte est un signal de gestion tiré des données et des règles. Ce n'est pas la preuve qu'une réforme a réussi.</p>"),
      ],
    },
    {
      part: P5,
      title: 'Synthèse : jalons, points d’attention et suite',
      blocks: [
        fig('31-executive-lower', 'Plus bas dans la Synthèse.', {
          w: 88,
          legend: [
            ['Livraison des jalons (par réforme).', "Jalons à échéance, en retard, achevés et au point mort, pour chaque réforme. Les jalons de l'ensemble du programme ont leur propre ligne."],
            ["À l'attention de la direction.", "Les risques élevés ouverts et les décisions en attente, jusqu'à cinq de chaque. Sélectionnez un identifiant pour ouvrir l'élément."],
            ['Jalons en retard et prochaines échéances.', "Les plus en retard d'abord, puis les plus proches. Chaque ligne nomme l'institution et compte les jours."],
          ],
          one: true,
        }),
        p("Plus bas viennent les <b>Actions clés de gestion</b> (actions ouvertes, les retards d'abord) et la <b>Note de qualité des mises à jour, par mois</b>. Le personnel du programme voit aussi la liste du Directeur du programme quand elle contient des éléments : ceux qui ont 14 jours de retard ou plus."),
        cols(
          h2('Replier un panneau') + p("Sélectionnez l'en-tête vert d'un panneau pour le replier. <b>Tout déplier</b> et <b>Tout replier</b> se trouvent au-dessus du premier panneau. Votre choix est retenu."),
          h2('Ouvrir un élément') + p("Sélectionnez n'importe quel identifiant souligné, comme MS-002. Il ouvre l'élément, avec son responsable, ses dates, ses preuves et sa dernière mise à jour."),
        ),
      ],
    },
    {
      part: P5,
      title: 'Parcours : où en est chaque réforme',
      blocks: [
        lead("Le Parcours montre le cheminement de chaque réforme à travers sept étapes, de <b>Problème identifié</b> à <b>Mise en œuvre</b>, et ce qu'elle prépare."),
        who(TOUS),
        fig('32-pathway', 'Parcours de RA1, Finance agricole.', {
          w: 78,
          legend: [
            ['Tous, RA1, RA2, RA3.', "Choisissez une réforme, ou voyez les trois. Les filtres d'évaluation, de statut et d'institution responsable sont à droite."],
            ['Les détails de la réforme.', 'Ses institutions chefs de file et sa note sur le périmètre. <b>Modifier les détails de la réforme</b> envoie un changement pour approbation.'],
            ['Étapes.', "Sept étapes numérotées avec leurs dates. Une étape en cours a sa carte. La ligne court jusqu'à l'étape la plus avancée ; une étape « Non marquée terminée » sur le chemin est signalée en orange, avec une note."],
            ['Instruments de réforme.', "Ce que la réforme prépare, par axe de travail : l'institution responsable de chaque instrument, l'étape atteinte, les jalons achevés et le prochain jalon."],
          ],
        }),
        p("Les sept petites marques à côté d'un instrument sont ses étapes : un disque plein, c'est fait ; un anneau avec un point, c'est en cours ; un anneau vide, c'est prévu ; un tiret, aucun jalon. Personne ne saisit l'étape : elle se déduit des jalons de l'instrument et change quand la mise à jour d'un jalon est approuvée."),
      ],
    },
    {
      part: P5,
      title: 'Parcours : une étape, et les éléments sous un instrument',
      blocks: [
        row(
          fig('33-pathway-stage', 'Une étape, ouverte.', { legend: [["Passage d'étape.", "Cinq contrôles pour savoir si la réforme est prête à quitter l'étape. Le personnel du programme les voit."], ['Enregistrer la décision de passage.', "Avancer, attendre ou arrêter, avec qui a décidé et pourquoi. Pour les responsables de réforme et les administrateurs. Elle passe en approbation."]], one: true }),
          fig('34-pathway-items', 'Axes de travail, instruments, activités et jalons.', { legend: [['Un dossier.', "Les axes de travail et les instruments s'ouvrent et se ferment comme des dossiers."], ['Le menu ⋯.', "<b>Mettre à jour</b> ouvre la fiche de mise à jour de l'élément."], ['Ajouter un jalon.', 'En ajoute un sous cet instrument.']], one: true }),
        ),
        h2("Les cinq contrôles du passage d'étape"),
        list(["Les preuves de l'étape sont validées.", "Les risques de la réforme sont revus : aucun risque ouvert n'a dépassé sa date de revue.", 'Chaque élément ouvert a un responsable nommé.', "L'étape suivante a une personne responsable nommée.", 'La décision de passage est enregistrée.']),
        p("Les étapes se terminent dans l’ordre. Ouvrez une étape pour joindre directement une preuve d’étape (fichier ou lien web), enregistrer la décision de passage, corriger les manques puis envoyer la progression pour approbation. Les exigences sont vérifiées de nouveau lors de l’approbation."),
        p("Le <b>Diagramme de Gantt</b> montre les mêmes éléments mois par mois : les activités en barres, du début à l'échéance, les jalons en losanges, et une ligne pour aujourd'hui. Choisissez une réforme en haut, ou les jalons de l'ensemble du programme."),
        note('Une évaluation porte toujours son nom', "Bleu terminé, vert dans les délais, orange à risque, rouge hors délai ou au point mort, gris non démarré. La couleur n'est jamais le seul signal."),
      ],
    },
    {
      part: P5,
      title: "Risques et goulots d'étranglement",
      blocks: [
        lead('La vue Risques répond à la question : qu’est-ce qui pourrait bloquer la mise en œuvre ?'),
        who(TOUS, 'La partie gouvernementale voit ses réformes seulement'),
        fig('35-risks', 'Le registre des risques.', {
          w: 58,
          legend: [
            ['Ajouter un risque.', 'Pour les responsables de réforme et les administrateurs.'],
            ['Quatre cases.', 'Risques ouverts élevés (15 et plus), moyens (8 à 14) et faibles (moins de 8), et revues en retard.'],
            ['Trois onglets.', "Registre, Carte de chaleur et Goulots d'étranglement."],
            ['Un risque.', "Son identifiant, sa catégorie et ses réformes, sa cotation avant et après atténuation, son responsable et sa date de revue. Sélectionnez-le pour l'ouvrir."],
          ],
        }),
        row(fig('36-risk-panel', 'Un risque, ouvert.', { legend: [['Mettre à jour.', 'Modifiez ce qui a changé et envoyez pour approbation.']], one: true }), fig('37-risk-heatmap', 'La carte de chaleur.')),
        p("Sur la <b>Carte de chaleur</b>, la probabilité monte vers le haut et l'impact vers la droite. Passez de <b>Risque inhérent</b> à <b>Risque résiduel</b>. Sélectionnez une case pour lister ses risques. <b>Goulots d'étranglement</b> liste les éléments bloqués ou en retard, par responsable et par institution."),
      ],
    },
    {
      part: P5,
      title: 'Suivi-évaluation : indicateurs et apprentissages',
      blocks: [
        lead("La vue Suivi-évaluation répond à la question : que réalisons-nous et qu'apprenons-nous ?"),
        who(PERSONNEL),
        fig('38-merl', 'Les indicateurs.', {
          w: 64,
          legend: [
            ['Quatre cases.', "Combien d'indicateurs il y a, combien ont un nombre approuvé, combien ont atteint leur cible de l'année 1, et combien attendent un nombre."],
            ['Trois onglets.', 'Indicateurs, Ventilations et Journal des apprentissages.'],
            ['Un indicateur.', "Son code et son nom, la cible de l'année 1, la dernière valeur approuvée avec sa date et sa confiance, et la progression vers la cible. Sélectionnez-le pour en savoir plus."],
          ],
          one: true,
        }),
        row(fig('39-merl-indicator', 'Un indicateur, ouvert.'), fig('40-merl-breakdowns', 'Les ventilations, sur une même échelle.')),
        note('Vide ne veut pas dire zéro', "Un indicateur sans nombre approuvé affiche « Aucune valeur approuvée ». Une note, « À confirmer » ou « N/A » n'est pas non plus un nombre. La cible de toute la durée du programme ne s'affiche qu'une fois confirmée. D'ici là, lisez la cible de l'année 1."),
      ],
    },
    {
      part: P5,
      title: 'Décisions et actions, et Portefeuille',
      blocks: [
        who(`${TOUS} pour Décisions et actions (la partie gouvernementale voit ses réformes seulement)`, `${PERSONNEL} pour le Portefeuille`),
        fig('41-governance', 'Décisions et actions : le registre des décisions.', {
          w: 58,
          legend: [['Enregistrer une décision.', 'Pour les responsables de réforme et les administrateurs.'], ['Quatre cases.', 'Décisions ouvertes, suivis en retard, adaptations approuvées et prochaine revue.'], ['Cinq onglets.', 'Décisions, Actions de suivi, Adaptations, Qui fait quoi et Revues.']],
          one: true,
        }),
        p("La liste s'ouvre sur les décisions ouvertes. Choisissez un statut et sélectionnez <b>Appliquer</b> pour voir les décisions mises en œuvre, closes ou annulées. Sélectionnez une décision pour lire pourquoi elle a été prise, son niveau, son suivi et son responsable."),
        row(fig('42-governance-actions', 'Actions de suivi : ce qui a été convenu, qui en répond, pour quand.'), fig('44-portfolio', 'Portefeuille : maturité, et ce que chaque réforme apporte et demande.')),
        p("Le <b>Portefeuille</b> montre la maturité de chaque réforme dès qu'une évaluation est enregistrée, puis les indicateurs d'effet auxquels elle contribue, les risques qui la contraignent et ses parties prenantes. La note de maturité suit une méthode proposée, pas encore validée ; la page le dit."),
      ],
    },

    // ---- Partie 6 ---------------------------------------------------------------------------------
    {
      part: P6,
      title: 'Ajouter un élément à une réforme',
      blocks: [
        lead("Pas besoin de classeur pour ajouter un axe de travail, un instrument, une activité ou un jalon."),
        who(...PROPOSENT),
        fig('50-add-record', 'Ajouter un jalon à RA1.', {
          w: 72,
          legend: [
            ["Le type d'élément.", 'Axe de travail, Livrable (un instrument de réforme), Activité ou Jalon.'],
            ['Où il se place.', 'Seules les réformes sur lesquelles vous travaillez vous sont proposées, avec leurs axes de travail et leurs instruments.'],
            ['Nom.', 'Obligatoire. Remplissez ce que vous savez d’autre.'],
            ['Institution responsable.', "Laissez vide si l'axe de travail ou l'instrument au-dessus en nomme déjà une."],
          ],
        }),
        steps([
          "Sélectionnez <b>+</b> en haut, puis <b>Ajouter un élément à une réforme</b>. Ou utilisez les liens <b>Ajouter</b> dans la vue Parcours de la réforme, là où l'élément se placera.",
          "Choisissez le type d'élément et vérifiez <b>Où il se place</b>.",
          'Donnez-lui un nom. Un nouvel élément commence <b>Non démarré</b>.',
          'Sélectionnez <b>Envoyer pour approbation</b> en bas du formulaire.',
        ]),
        note("Vous ne saisissez pas d'identifiant", "Le système attribue l'identifiant quand l'élément est approuvé. Il apparaît alors dans le Parcours. Tout élément ouvert doit avoir un responsable : une institution ou une personne nommée."),
      ],
    },
    {
      part: P6,
      title: 'Ajouter un risque',
      blocks: [
        who(...ENREGISTRENT),
        row(
          fig('52-add-risk', 'Le risque : quoi et qui.', { legend: [['Réformes concernées.', 'Cochez-en au moins une. Les administrateurs peuvent tout laisser décoché pour un risque du programme entier.'], ['Description.', 'Ce qui pourrait mal tourner.'], ['Catégorie, responsable, statut.', 'Un risque a pour responsable une personne nommée.']], one: true }),
          fig('53-add-risk-lower', 'Sa gravité, et ce qui est fait.', { legend: [['Probabilité et impact.', 'De 1 à 5, avant et après atténuation.'], ['Ce qui est fait.', 'Atténuation, déclencheur, traitement et prochaine date de revue.'], ['Envoyer pour approbation.', '']], one: true }),
        ),
        steps(["Dans <b>Risques</b>, sélectionnez <b>Ajouter un risque</b>. Ou sélectionnez <b>+</b> en haut, puis <b>Ajouter un risque</b>.", 'Cochez les réformes, décrivez le risque et choisissez sa catégorie, son responsable et son statut.', 'Évaluez sa probabilité et sa gravité.', "Dites ce qui est fait et quand il sera revu.", 'Sélectionnez <b>Envoyer pour approbation</b>.']),
        p("La cotation est la probabilité fois l'impact. Pour mettre à jour un risque plus tard, ouvrez-le dans <b>Risques</b> et sélectionnez <b>Mettre à jour</b> dans le panneau. Pour changer les réformes concernées, adressez-vous au Secrétariat."),
      ],
    },
    {
      part: P6,
      title: 'Enregistrer une décision',
      blocks: [
        who(...ENREGISTRENT),
        row(
          fig('54-record-decision', 'La décision.', { legend: [['Réformes concernées.', 'Cochez les réformes.'], ['La décision.', "Ce qui a été décidé, la date et le type. Ajoutez l'instance, qui a décidé et pourquoi, si vous les connaissez."]], one: true }),
          fig('55-record-decision-lower', 'Le suivi.', { legend: [['Suivi principal.', 'Qui fait quoi, pour quand.'], ['Autres actions de suivi.', 'Chacune a besoin d’un responsable.'], ['Ajouter une action.', "Jusqu'à 10."]], one: true }),
        ),
        steps(["Dans <b>Décisions et actions</b>, sélectionnez <b>Enregistrer une décision</b>. Ou sélectionnez <b>+</b> en haut, puis <b>Enregistrer une décision</b>.", 'Cochez les réformes. Écrivez ce qui a été décidé, la date et le type de décision.', "Sous <b>Suivi principal</b>, dites qui fait quoi, pour quand. Une décision sans suivi perd des points de qualité.", 'Sélectionnez <b>Envoyer pour approbation</b>.']),
        p("Une fois approuvée, la décision apparaît dans <b>Décisions et actions</b>, sous <b>Décisions</b>, et ses actions sous <b>Actions de suivi</b>. Une décision ne peut pas être modifiée à l'écran une fois enregistrée."),
      ],
    },
    {
      part: P6,
      title: "Modifier les détails d'une réforme",
      blocks: [
        who(...PROPOSENT),
        row(
          fig('56-reform-details', 'Les détails de RA1.', { legend: [['Les champs.', 'Nom en anglais, nom en français, institutions chefs de file et note sur le périmètre.'], ['Envoyer pour approbation.', "Seul ce que vous avez changé part chez l'approbateur."]], one: true }),
          steps(['Ouvrez <b>Parcours</b> et sélectionnez le code de la réforme en haut.', 'Sélectionnez <b>Modifier les détails de la réforme</b>.', 'Modifiez ce qui a changé.', 'Sélectionnez <b>Envoyer pour approbation</b>.']) +
            p("Le code, l'étape et l'évaluation d'une réforme ne se saisissent jamais : l'étape vient de ses fiches d'étape et l'évaluation se calcule. Une nouvelle réforme ne peut pas être ajoutée à l'écran : le périmètre du programme fixe les trois réformes."),
        ),
        h2("Ce qui se fait à l'écran, et ce qui demande encore un classeur"),
        table(
          ['Élément', "Ajouter à l'écran", "Modifier à l'écran", 'Demande encore le classeur ou le Secrétariat'],
          [
            ['Axe de travail, instrument, activité, jalon', 'Oui', 'Oui, chaque champ', 'Le déplacer sous un autre parent ; un jalon du programme entier'],
            ['Risque', 'Oui', 'Oui', 'Changer les réformes concernées'],
            ['Décision', 'Oui, avec ses actions de suivi', 'Non', 'Modifier une décision enregistrée'],
            ['Action', "Seulement avec une nouvelle décision", 'Non', 'Une action seule ; la marquer faite'],
            ['Preuve', 'Un fichier, sur une fiche de mise à jour', 'Non', 'Une preuve qui est un lien web ; son titre ou son type'],
            ["Fiche d'étape", 'Non', "Non. Le panneau d'étape enregistre une décision d'avancer, d'attendre ou d'arrêter", 'Tout le reste'],
            ["Valeur d'indicateur", 'Non', 'Non', 'Tout'],
          ],
          [26, 20, 22, 32],
        ),
      ],
    },

    // ---- Partie 7 ---------------------------------------------------------------------------------
    {
      part: P7,
      title: 'Importation groupée : beaucoup d’éléments à la fois',
      blocks: [
        lead("Le modèle Excel sert aux gros lots. Pour modifier ou ajouter un seul élément, utilisez la fiche de mise à jour ou <b>Nouveau</b>."),
        who(ADMINS, 'Chargé(e)s de suivi-évaluation', 'Responsables de réforme'),
        fig('60-bulk-upload', "La page d'importation.", {
          w: 80,
          legend: [['Télécharger le modèle.', 'Le tableau de bord vous donne la version 1.1.0. Les copies plus anciennes sont refusées.'], ['Le fichier.', 'Excel (.xlsx) ou CSV, jusqu’à 5 Mo.'], ['Importer et vérifier.', 'Le fichier est vérifié aussitôt.']],
          one: true,
        }),
        h2('Remplir le modèle'),
        cols(
          list(['Ne remplissez que les feuilles dont vous avez besoin.', 'Les cellules jaunes sont à remplir. Les cellules grises sont verrouillées, tout comme les feuilles.', 'Choisissez les valeurs dans les listes déroulantes. Saisissez les dates comme des dates. Pas de formules.']),
          list(["Pour mettre à jour un élément, donnez son identifiant et seulement les cellules qui changent. <b>Une cellule vide laisse la valeur enregistrée telle quelle.</b>", "Tout élément ouvert a besoin d'un responsable. Dans le modèle 1.1.0, c'est une personne, par son adresse e-mail dans <b>owner_email</b>."]),
        ),
        note("Pour l'instant, les nouveaux éléments importés ont besoin d'un identifiant", "Le modèle dit de laisser l'identifiant vide pour un nouvel axe de travail, livrable, activité ou action, mais les contrôles ne le permettent pas encore. Pour ajouter un élément sans identifiant, ajoutez-le à l'écran."),
      ],
    },
    {
      part: P7,
      title: "Importation groupée : corriger ce que montre l'aperçu",
      blocks: [
        lead("Après l'importation, vous voyez un aperçu. Rien n'a encore changé sur le tableau de bord."),
        fig('61-bulk-preview', "Un fichier de deux lignes : l'une passe, l'autre a un statut absent des listes.", {
          w: 76,
          legend: [
            ['Le résumé.', `Si le fichier est accepté, sa note de qualité (il faut ${PASS}) et le nombre de cellules rouges et orange.`],
            ['Lignes à corriger.', '<b>Les afficher</b> mène aux lignes.'],
            ['Deux façons de continuer.', '<b>Télécharger la liste des problèmes (CSV)</b> pour la traiter dans Excel, ou <b>Importer un fichier corrigé</b>.'],
            ['Un problème.', "Les cellules rouges doivent être corrigées. Les cellules orange font baisser la note. Le message est dans la colonne Problèmes, avec le numéro de la règle."],
            ['Enregistrer les corrections et vérifier à nouveau.', 'Corrigez les cellules ici même, puis revérifiez.'],
          ],
        }),
        p(`Quand il n'y a plus de cellule rouge et que la note atteint ${PASS}, l'importation part chez l'approbateur en un seul lot. Dans une importation du Secrétariat, chaque ligne est enregistrée comme saisie pour la personne nommée dans <b>reported_by_email</b>, et cette personne est prévenue. Aucune personne nommée sur une ligne ne peut approuver le fichier.`),
      ],
    },
    {
      part: P7,
      title: 'Convertir un plan de travail',
      blocks: [
        lead("Transformez le plan de travail d'un partenaire, au format Excel du programme, en fichier d'importation groupée rempli."),
        who('Super-administrateurs', ADMINS, 'Chargé(e)s de suivi-évaluation', 'Responsables de réforme'),
        steps([
          "Ouvrez <b>Importation groupée</b>. Sous <b>Obtenez votre modèle</b>, suivez le lien du plan de travail pour ouvrir <b>Convertir un plan de travail</b>.",
          "Choisissez le classeur dans <b>Fichier du plan de travail (.xlsx)</b>. Si toutes les lignes où <b>Livrable</b> est vide relèvent du même livrable, choisissez-le dans <b>Livrable pour les lignes dont la colonne Livrable est vide</b>. Une cellule <b>Livrable</b> remplie doit contenir l'identifiant ou le nom exact du livrable.",
          "Sélectionnez <b>Convertir</b>. Le fichier téléchargé utilise le modèle d'importation 1.2.0. Il s'ouvre sur <b>Work_plan_check</b>, qui indique le résultat de chaque ligne et ce qu'il faut compléter.",
          "Faites les corrections demandées dans <b>Activities</b> et <b>Milestones</b>. Renseignez les livrables et les identifiants manquants. Pour un responsable manquant, indiquez l'adresse e-mail enregistrée dans <b>owner_email</b> ou l'institution responsable dans <b>owner_institution</b>. Pour un nouveau jalon, choisissez <b>milestone_type</b> et <b>pathway_stage</b>. Corrigez les dates signalées. Pour un élément à 100 %, renseignez la date d'achèvement dans <b>actual_date</b> et vérifiez qu'il a une preuve.",
          "Enregistrez le fichier et importez-le depuis <b>Importation groupée</b>. La feuille <b>Work_plan_check</b> peut rester dans le fichier. Corrigez les problèmes signalés lors de l'importation. Une autre personne doit approuver le fichier pour que le tableau de bord change.",
        ]),
        p("Le convertisseur lit la feuille <b>Calendrier</b>. Une ligne qui a un nom d'activité et deux dates identiques devient un jalon. Les autres lignes qui ont un nom deviennent des activités. Les lignes sans nom d'activité sont ignorées."),
        p("Le mois suivant, gardez les mêmes noms, les mêmes livrables et les mêmes types d'éléments pour mettre à jour les éléments existants. Lisez <b>Sur le tableau de bord mais pas dans le plan de travail</b>, surtout si le partenaire a renommé une activité. La conversion ne change rien sur le tableau de bord."),
      ],
    },
    {
      part: P7,
      title: "Saisir une mise à jour pour quelqu'un d'autre",
      blocks: [
        lead("Utilisez cette fonction quand quelqu'un vous donne une mise à jour par téléphone, WhatsApp, en réunion ou par courrier, sans la saisir lui-même."),
        who(`${ADMINS} (le Secrétariat)`),
        fig('63-on-behalf', 'Choisir la personne.', {
          w: 80,
          legend: [["Pour quelqu'un d'autre.", 'Dans le menu de gauche, sous Travail.'], ['Personne.', "Toutes les personnes responsables d'éléments, y compris celles qui ne se connectent pas."], ['Afficher ses éléments.', "Ses éléments ouverts s'affichent, les retards d'abord."], ['Un élément.', 'Sélectionnez-le pour ouvrir sa fiche de mise à jour.']],
        }),
        row(
          fig('64-on-behalf-card', "La fiche indique pour qui est la mise à jour.", { legend: [["Comment vous l'avez reçue, et quand.", 'Obligatoire.'], ['Note.', 'Facultative.'], ["Preuve de l'instruction.", "Facultative : une photo du procès-verbal ou une capture du message. Elle sert à l'approbateur ; ce n'est pas une preuve que le travail est fait."]], one: true }),
          steps(["Choisissez la personne et ouvrez l'élément.", "Dites comment vous avez reçu la mise à jour, et quand.", "Remplissez la mise à jour comme d'habitude.", 'Sélectionnez <b>Envoyer pour approbation</b>.']) +
            p("La mise à jour passe les mêmes contrôles et la même approbation. La personne est prévenue qu'une mise à jour a été saisie pour elle, pour pouvoir signaler une erreur. Une fois approuvée, l'élément indique qu'elle a été « saisie par vous pour elle ». Elle ne peut pas l'approuver elle-même."),
        ),
      ],
    },
    {
      part: P7,
      title: 'Dossiers de revue',
      blocks: [
        lead("Un dossier de revue rassemble ce dont une revue a besoin, tel que les données se présentaient le jour de sa préparation."),
        who(`${ADMINS} préparent les dossiers`, `${PERSONNEL} les lit`),
        fig('65-reviews', 'Préparer un dossier.', { w: 54, legend: [['Revue, et date de la revue.', 'La revue mensuelle de la Composante 1 ou la revue stratégique trimestrielle.'], ['Préparer le dossier.', 'Préparer à nouveau crée une nouvelle version. Les versions précédentes restent telles quelles.']], one: true }),
        fig('66-review-pack', 'Un dossier préparé.', { w: 54, legend: [['Dossier préparé.', 'Il est enregistré sous un numéro de version.'], ['Imprimer ou enregistrer en PDF, Télécharger le fichier.', 'Une copie à imprimer, ou une copie à garder ou envoyer par e-mail.'], ['Quatre parties.', 'Préparer, Examiner, Décider et Suivre. Lisez-le dans votre langue.']], one: true }),
        p("Préparez le dossier après la date limite mensuelle, deux jours ouvrables avant la revue. Dans la partie 2, <b>Exceptions</b> liste ce qui demande une décision plutôt qu'un compte rendu : les éléments ouverts sans responsable nommé, les éléments hors tolérance, les dates prévues modifiées depuis la dernière revue et les contrôles de passage d'étape."),
      ],
    },

    // ---- Partie 8 ---------------------------------------------------------------------------------
    {
      part: P8,
      title: 'Mon compte',
      blocks: [
        lead('Sélectionnez vos initiales en haut à droite, puis <b>Mon compte</b>.'),
        who(TOUS),
        fig('70-account', 'Mon compte.', {
          w: 84,
          legend: [['Profil.', "Ce que le programme a enregistré pour vous, avec les réformes sur lesquelles vous travaillez. Pour changer quoi que ce soit, adressez-vous à un administrateur du programme."], ['Préférences.', "Votre langue, et si vous recevez l'e-mail quotidien. Sélectionnez <b>Enregistrer les préférences</b>."], ['Connexion et sécurité.', "Comment vous vous connectez, si la connexion en deux étapes est active pour vous, votre dernière connexion, et <b>Se déconnecter</b>."]],
          one: true,
        }),
        note('Se déconnecter ferme votre session partout', "Sur un ordinateur partagé, personne ne peut continuer à votre place. Ce que vous aviez saisi sans l'envoyer est effacé de ce navigateur."),
      ],
    },
    {
      part: P8,
      title: 'Ma qualité des données, les contrôles et le guide intégré',
      blocks: [
        row(
          fig('71-my-data-quality', 'Ma qualité des données.'),
          h2('Ma qualité des données') +
            p(`Sous vos initiales. Elle montre comment vos propres mises à jour passent les contrôles : votre note moyenne face au seuil de ${PASS}, combien ont réussi du premier coup, vos tentatives, et les contrôles qui vous arrêtent le plus.`) +
            p("Seuls vous et les administrateurs voient ces chiffres. Ils servent à envoyer des mises à jour plus propres, pas à vous évaluer."),
        ),
        row(
          fig('72-rules', 'Les contrôles, en clair.', { legend: [['Recherche.', "Par numéro de règle, comme B09, ou par mots."]], one: true }),
          fig('73-help', 'Comment utiliser le tableau de bord.', { legend: [['Votre rôle.', 'La page montre ce que votre rôle peut faire.'], ['Sur cette page.', 'Aller à une section.']], one: true }),
        ),
        p("Les deux pages sont sous <b>?</b> en haut. <b>Tous les contrôles, en clair</b> regroupe chaque contrôle : ceux qui doivent passer pour envoyer, ceux qui comptent dans la note, les contrôles de fichier des importations, et ceux qui sont corrigés pour vous. <b>Comment utiliser le tableau de bord</b> est le guide court de votre rôle, en anglais et en français. Sur un téléphone, il est sous vos initiales."),
      ],
    },

    // ---- Partie 9 ---------------------------------------------------------------------------------
    {
      part: P9,
      title: "Les pages d'administration, et qui a accès",
      blocks: [
        lead("Les administrateurs ont un groupe <b>Administration</b> en bas du menu de gauche."),
        who(ADMINS, 'Super-administrateurs'),
        fig('80-admin', "La page d'administration.", { w: 78, legend: [['Administration.', 'Qualité des données, Personnes et accès (la page s’intitule <b>Utilisateurs et accès</b>), Tâches et Erreurs.']], one: true }),
        fig('81-users', 'Utilisateurs et accès.', { w: 78, legend: [['Ajouter un utilisateur.', 'Ouvre un panneau à droite. <b>Personnes sans compte</b> sert pour les responsables qui ne se connectent pas.'], ['Un utilisateur.', "Son institution, son rôle, ses réformes, si le compte est actif, son application d'authentification et sa dernière connexion. Sélectionnez le nom pour l'ouvrir."]], one: true }),
        p("Filtrez la liste par nom ou adresse e-mail, rôle et statut, puis sélectionnez <b>Appliquer</b>. Pour vérifier l'accès de quelqu'un, lisez sa ligne : institution, rôle et réformes."),
      ],
    },
    {
      part: P9,
      title: 'Ajouter un utilisateur',
      blocks: [
        row(
          fig('82-add-user', 'Qui est la personne.', { legend: [['Adresse e-mail et nom complet.', "L'adresse avec laquelle elle se connectera. Les adresses personnelles sont acceptées."], ['Institution.', "Une étiquette affichée à côté de son nom. Elle ne change pas ce qu'elle peut voir."], ["Type d'utilisateur.", 'Personnel du programme, institution, chargé(e) de suivi-évaluation ou administrateur du programme.']], one: true }),
          fig('83-add-user-access', 'Ce que la personne peut faire.', { legend: [['Par réforme.', 'Aucun accès, Lecture seule, Modifier, ou Modifier et approuver.'], ['Enregistré comme.', 'Le rôle sous lequel vos choix sont enregistrés.'], ["Envoyer l'invitation.", 'La personne reçoit un e-mail et doit se connecter une première fois endéans 48 heures.']], one: true }),
        ),
        table(
          ['Vous voulez que la personne', "Type d'utilisateur", 'Par réforme'],
          [
            ['Travaille sur une seule réforme', 'Personnel du programme', '<b>Modifier</b> sur cette réforme. Laissez les autres en <b>Lecture seule</b>'],
            ['Approuve les changements d’une réforme', 'Personnel du programme', '<b>Modifier et approuver</b> sur cette réforme'],
            ['Lise tout, sans rien modifier', 'Personnel du programme', '<b>Lecture seule</b> partout'],
            ['Voie sa seule réforme, en tant qu’institution', 'Institution', '<b>Lecture seule</b> sur cette réforme. <b>Aucun accès</b> sur les autres'],
            ["Saisisse et approuve les valeurs d'indicateurs", 'Chargé(e) de suivi-évaluation', 'Rien à choisir'],
            ['Gère les utilisateurs et approuve pour toute réforme', 'Administrateur du programme', 'Rien à choisir'],
          ],
          [38, 24, 38],
        ),
        note('Donnez le rôle le plus bas qui permet de faire le travail', "Une institution sans réforme choisie ne voit aucune réforme. Si la liste indique <b>Invitation expirée</b>, ouvrez la personne et sélectionnez <b>Renvoyer l'invitation</b>."),
      ],
    },
    {
      part: P9,
      title: 'Modifier un utilisateur, désactiver un compte, personnes sans compte',
      blocks: [
        fig('84-user', "La page d'un utilisateur.", { w: 66, legend: [['Ce que la personne peut faire, par réforme.', 'Modifiez les choix ici.'], ['Enregistrer.', 'Enregistre le nouvel accès.'], ['Désactiver le compte.', "Empêche la personne de se connecter. Rien de ce qu'elle a fait n'est supprimé."], ['Modifications de ce compte.', 'Chaque modification, avec sa date.']] }),
        row(
          fig('85-people', 'Personnes sans compte.', { legend: [['Ajouter une personne.', "Pour qu'elle puisse être responsable d'éléments et qu'on puisse saisir pour elle."]], one: true }),
          h2("Quand quelqu'un s'en va") + steps(['Ouvrez <b>Utilisateurs et accès</b> et sélectionnez la personne.', 'Sélectionnez <b>Désactiver le compte</b>.', "Confiez ses éléments ouverts à quelqu'un d'autre."]) +
            h2('Les personnes qui ne se connecteront pas') + p("Ajoutez-les sous <b>Personnes sans compte</b>. Le Secrétariat saisit ensuite leurs mises à jour avec <b>Pour quelqu'un d'autre</b>. Vous pouvez donner un compte à n'importe laquelle d'entre elles plus tard."),
        ),
      ],
    },
    {
      part: P9,
      title: 'Qualité des données, tâches planifiées et erreurs',
      blocks: [
        row(
          fig('86-data-quality', 'Qualité des données, pour toutes les mises à jour.'),
          h2('Qualité des données') + p("Comment les mises à jour passent les contrôles : la note moyenne, la réussite au premier essai, les tentatives et les tentatives rejetées. <b>À surveiller</b> est une liste numérotée de choses à faire, chacune avec son bouton : voir les contrôles qui arrêtent les mises à jour, envoyer une notification de formation, lire un contrôle, ou voir qui est responsable des éléments au point mort. Les chiffres par personne sont réservés aux administrateurs."),
        ),
        fig('87-jobs', 'Tâches planifiées.', { w: 70, legend: [["État de l'e-mail.", 'Si les rappels et résumés partent par e-mail en plus des Notifications.'], ['État.', 'Selon le calendrier, en pause ou arrêtée.'], ['Lancer maintenant, Pause, Arrêter, Changer le calendrier.', "Lancer une tâche deux fois le même jour n'envoie rien en double."]], one: true }),
        cols(
          h2('Les quatre tâches') + list(['<b>Contrôle nocturne :</b> marque comme au point mort les éléments non confirmés depuis 30 jours.', '<b>Rappels et escalades du jour.</b>', '<b>Résumé hebdomadaire</b>, le lundi à 07:00, heure de Kinshasa.', '<b>Instantané de fin de mois.</b>']),
          h2('Erreurs') + p("Quand quelque chose ne va pas, la personne voit une référence comme E-7K2Q9X. Demandez-la-lui, avec la page et l'heure, et cherchez-la dans <b>Erreurs</b>. Ne demandez jamais un lien de connexion ni une capture d'écran montrant des données privées."),
        ),
      ],
    },

    // ---- Partie 10 --------------------------------------------------------------------------------
    {
      part: P10,
      title: 'Si vous représentez la partie gouvernementale',
      blocks: [
        lead("Le compte d'une institution lit ses propres réformes et ne modifie rien."),
        fig('90-counterpart', 'La Synthèse pour la partie gouvernementale de RA1.', { w: 74, legend: [['Vos vues.', "Synthèse, Parcours, Diagramme de Gantt, Risques et Décisions et actions. Le groupe Travail ne propose rien à envoyer ni à approuver."]], one: true }),
        fig('91-counterpart-note', 'La ligne en bas de chaque page.', { w: 74, legend: [['Limitée à vos réformes.', 'Les pages nomment des institutions, pas des personnes.']], one: true }),
        cols(
          h2('Ce que vous voyez') + list(["<b>Synthèse</b>, <b>Parcours</b> et <b>Diagramme de Gantt</b> : les instruments, jalons, étapes et calendrier de vos réformes.", '<b>Risques</b> : les risques de vos réformes, en registre et en carte de chaleur.', '<b>Décisions et actions</b> : les décisions et actions de suivi de vos réformes.', "Les preuves d'un élément sont listées. Un fichier ne s'ouvre que s'il a été marqué comme partagé avec vous."]),
          h2('Ce que vous ne voyez pas') + list(['Les autres réformes.', 'Le Portefeuille, le Suivi-évaluation, les adaptations, Qui fait quoi et les dossiers de revue.', 'La qualité des données de quiconque.']) +
            p("Pour corriger un élément, adressez-vous à votre responsable de réforme ou au Secrétariat. Si une page n'affiche aucune réforme, aucune n'a encore été attribuée à votre compte : demandez à l'administrateur du programme."),
        ),
        note("C'est une proposition", "Ce que lit la partie gouvernementale attend la confirmation du chef de projet."),
      ],
    },
    {
      part: P10,
      title: 'Ce que chaque rôle voit et fait',
      blocks: [
        table(
          ['Rôle', 'Lit', 'Modifie'],
          [
            ['Super-administrateur', 'Tout', "Tout, y compris les utilisateurs, les ensembles de règles et les listes de valeurs. N'approuve qu'en urgence, avec une raison enregistrée"],
            ['Administrateur du programme', 'Tout', "Envoie et approuve les changements de toute réforme. Gère les utilisateurs. Saisit pour quelqu'un d'autre. Prépare les dossiers de revue"],
            ['Responsable de réforme', 'Tout', 'Envoie les changements de ses réformes. Approuve là où <b>Modifier et approuver</b> a été choisi. Ajoute des risques et enregistre des décisions. Importe des classeurs'],
            ['Point focal', 'Tout', "Envoie les changements de ses réformes. N'approuve pas"],
            ['Chargé(e) de suivi-évaluation', 'Tout', "Envoie des valeurs d'indicateurs et des preuves. Approuve les valeurs d'indicateurs. Importe des classeurs"],
            ['Lecteur (interne)', 'Tout', 'Rien'],
            ['Lecteur (homologue gouvernemental)', 'Ses réformes seulement, avec les institutions nommées et aucun nom de personne', 'Rien'],
          ],
          [24, 26, 50],
        ),
        h2('Où aller pour chaque tâche'),
        table(
          ['Je veux', 'Où', 'Voir'],
          [
            ['Voir où en est le programme', '<b>Synthèse</b>', 'Partie 5'],
            ['Voir où en est une réforme dans son parcours', '<b>Parcours</b>', 'Partie 5'],
            ['Voir le calendrier d’une réforme mois par mois', '<b>Diagramme de Gantt</b>', 'Partie 5'],
            ['Voir les risques, ou les décisions et actions', '<b>Risques</b>, <b>Décisions et actions</b>', 'Partie 5'],
            ['Voir les indicateurs', '<b>Suivi-évaluation</b>', 'Partie 5'],
            ['Trouver un élément', 'La recherche, en haut', 'Partie 2'],
            ['Modifier un élément, ou confirmer qu’il est exact', '<b>Mes éléments</b>, puis la fiche', 'Partie 3'],
            ['Joindre une preuve', 'La fiche, <b>Joindre un fichier</b>', 'Partie 3'],
            ['Approuver un changement', '<b>Approbations</b>', 'Partie 4'],
            ['Ajouter un élément, un risque ou une décision', '<b>+</b> en haut', 'Partie 6'],
            ['Modifier beaucoup d’éléments à la fois', '<b>Importation groupée</b>', 'Partie 7'],
            ["Saisir une mise à jour reçue de quelqu'un", "<b>Pour quelqu'un d'autre</b>", 'Partie 7'],
            ['Lire un dossier de revue', '<b>Revues</b>', 'Partie 7'],
            ['Ajouter un utilisateur ou changer son accès', '<b>Administration</b>, puis <b>Personnes et accès</b>', 'Partie 9'],
          ],
          [44, 40, 16],
        ),
      ],
    },
    {
      part: P10,
      title: 'Si vous êtes bloqué(e)',
      blocks: [
        table(
          ['Ce que vous voyez', 'Que faire'],
          [
            ["La page dit que votre adresse n'est pas enregistrée", "Utilisez l'adresse enregistrée par le programme, ou demandez à l'administrateur du programme de vous ajouter."],
            ["Aucun e-mail de connexion n'arrive", "Attendez cinq minutes, regardez dans les courriers indésirables, vérifiez l'adresse, puis demandez un nouveau lien. Si cela se répète, prévenez le Secrétariat."],
            ['Le lien indique qu’il a expiré', "Un lien ne fonctionne qu'une fois et dure une heure. Demandez-en un nouveau et ouvrez l'e-mail le plus récent."],
            ['Votre code à 6 chiffres est refusé', "Attendez le code suivant. Vérifiez que votre téléphone règle son heure automatiquement."],
            ['Vous vous connectez mais un élément ou une réforme manque', "Votre rôle ou vos réformes ne l'incluent peut-être pas. Demandez à l'administrateur du programme. N'utilisez pas le compte de quelqu'un d'autre."],
            ['« Pas encore envoyé »', 'Lisez le message à côté de chaque champ, corrigez les points rouges et renvoyez. Sélectionnez le numéro de la règle pour lire le contrôle en clair.'],
            ["Votre mise à jour n'apparaît pas sur le tableau de bord", "Elle attend l'approbation, a été renvoyée, ou a été arrêtée par les contrôles. Regardez <b>Mes éléments</b> et <b>Notifications</b>."],
            ["Un bouton de ce guide n'est pas sur votre écran", "Votre rôle n'a pas cette tâche. Le tableau des rôles, page précédente, dit qui l'a."],
            ['Un élément apparaît au point mort', "Personne ne l'a confirmé depuis plus de 30 jours. Mettez-le à jour, ou confirmez que rien n'a changé."],
            ['Une page d’erreur avec une référence', "Envoyez la référence, la page et l'heure au Secrétariat. N'envoyez jamais un lien de connexion."],
            ['Vous voyez des données que vous ne devriez pas voir', "Arrêtez, notez la page et l'heure, et prévenez aussitôt le Secrétariat. Ne téléchargez rien et ne transférez rien."],
          ],
          [38, 62],
        ),
        h2('Les mots du tableau de bord'),
        table(
          ['Mot', 'Sens'],
          [
            ['Instrument de réforme', 'Ce que prépare une réforme : une loi, un décret, un arrêté ministériel, une norme ou un cadre. Le tableau de bord l’appelle aussi livrable.'],
            ['Jalon', "Un point daté sur le chemin d'un instrument. Une <b>étape de décision</b> est un jalon où une décision est prise."],
            ['Évaluation (RAG)', 'Bleu terminé, vert dans les délais, orange à risque, rouge hors délai ou au point mort, gris non démarré. Calculée à partir des données, jamais saisie.'],
            ['Non actualisé', 'Non confirmé depuis plus de 30 jours.'],
            ['Tolérance', "Le glissement admis par rapport au plan d'origine avant que le Directeur du programme ne décide : 30 jours."],
            ['Point focal', 'La personne, dans une institution ou une équipe, qui envoie les mises à jour de ses éléments.'],
            ['Suivi-évaluation', 'Le suivi, l’évaluation, la recherche et l’apprentissage du programme (MERL en anglais).'],
          ],
          [24, 76],
        ),
      ],
    },
    {
      part: P10,
      title: 'Source et statut de ce guide',
      blocks: [
        p("Ce guide décrit le tableau de bord tel qu'il était le 9 décembre 2026, après la révision du périmètre du 18 novembre 2026 et les mises à jour de décembre 2026 (nouvelle interface, preuves d’étape à l’écran, aperçu des fichiers et graphe Liens). Chaque écran a été pris dans l'application en fonctionnement."),
        h2('À confirmer avant une large diffusion'),
        list([
          "<b>Le français.</b> Ce guide et le tableau de bord suivent l'usage administratif de la RDC (décision 165). Aucun lecteur congolais ne les a encore relus ; deux choix méritent une confirmation : <i>point focal</i> comme nom de rôle, et <i>endéans</i>.",
          '<b>Accès de la partie gouvernementale.</b> Ce que lit une institution est une proposition qui attend la confirmation du chef de projet.',
          '<b>Note de maturité.</b> La méthode du Portefeuille est proposée et pas encore validée.',
          "<b>Données provisoires.</b> Les identifiants et les dates des données révisées du 18 novembre 2026 sont provisoires. Les cibles de toute la durée du programme ne s'affichent qu'une fois confirmées.",
          "<b>Adresse et contacts.</b> Ajoutez l'adresse du tableau de bord et les coordonnées du Secrétariat avant d'envoyer ce guide.",
        ]),
        h2('À propos des écrans'),
        list([
          "Les écrans ont été pris sur une copie privée du tableau de bord contenant les données révisées du 18 novembre 2026, sans rien changer aux données partagées ni à celles en ligne.",
          "Les personnes affichées sont des comptes de démonstration. Les mises à jour, la note de l'approbateur et le fichier importé ont été saisis pour ce guide.",
          "Les noms des éléments (réformes, jalons, instruments) restent en anglais, comme dans les données du programme.",
          "Le tableau de bord porte la mention <b>Prototype</b>. Les écrans peuvent changer. Le guide intégré au tableau de bord, sous <b>?</b>, est toujours la version courte et à jour pour votre rôle.",
        ]),
        note('Aide', "Adressez-vous à votre responsable de réforme ou au Secrétariat du programme. Dans le tableau de bord, <b>?</b> en haut ouvre le guide court et les contrôles en clair."),
      ],
    },
  ], 'fr');
}
