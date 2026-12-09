// Additional walkthrough pages for the current dashboard, in the same order in both editions.
import { fig, lead, list, note, steps, table, who, type Page } from './layout';

export function trainingRefresh(pages: Page[], lang: 'en' | 'fr'): Page[] {
  const en = lang === 'en';
  const home: Page = {
    part: en ? 'Part 2 · Finding your way' : 'Partie 2 · Se repérer',
    title: en ? 'Home: search and choose where to go' : 'Accueil : rechercher et choisir une page',
    blocks: [
      lead(en ? 'Signing in opens Executive. The house in the top bar opens Home from any page.' : 'La connexion ouvre la Synthèse. La maison dans la barre du haut ouvre l’Accueil depuis toute page.'),
      fig('09-home', en ? 'The home page in the programme’s current colours and logo.' : 'L’Accueil avec les couleurs et le logo actuels du programme.', {
        w: 94, legend: en ? [
          ['The green band.', 'The programme, what the dashboard is for, and its search.'],
          ['Search.', 'Start typing a name or ID. Choose a suggestion, or press Enter to see all results.'],
          ['Most used.', 'Direct links to the pages you use most, limited to what your role may open.'],
        ] : [
          ['Le bandeau vert.', 'Le programme, l’utilité du tableau de bord et sa recherche.'],
          ['Recherche.', 'Commencez un nom ou un identifiant. Choisissez une suggestion ou appuyez sur Entrée pour tous les résultats.'],
          ['Les plus utilisés.', 'Des accès directs aux pages utiles, selon les droits de votre rôle.'],
        ],
      }),
      list(en ? [
        '<b>Services and information</b> groups the dashboard’s areas and their links.',
        '<b>Featured</b> shows what needs you: approvals, returned updates, overdue or stalled items, and unread notices.',
        '<b>Latest activity</b> shows recent approved changes. Search accepts near spellings, accents and IDs.',
      ] : [
        '<b>Services et informations</b> regroupe les domaines du tableau de bord et leurs liens.',
        '<b>À la une</b> montre ce qui vous attend : approbations, mises à jour renvoyées, retards, éléments au point mort et notifications non lues.',
        '<b>Activité récente</b> présente les changements approuvés. La recherche accepte les graphies proches, les accents et les identifiants.',
      ]),
    ],
  };
  const evidence: Page = {
    part: en ? 'Part 3 · Keeping your items up to date' : 'Partie 3 · Tenir vos éléments à jour',
    title: en ? 'Attach files and keep them with your update' : 'Joindre des fichiers à votre mise à jour',
    blocks: [
      lead(en ? 'A file ready to send belongs to this update. Check its details before sending it for approval.' : 'Un fichier prêt à envoyer appartient à cette mise à jour. Vérifiez ses détails avant l’envoi pour approbation.'),
      fig('14a-queued-evidence', en ? 'An example file, uploaded and ready to send.' : 'Un fichier d’exemple téléversé et prêt à envoyer.', {
        w: 78, legend: en ? [
          ['Ready to send.', 'Give the file a clear title, type, document date and source institution. Remove it here if it should not go with this update.'],
          ['Attach another file.', 'Add more evidence. The queue lists the files already attached, so you do not need to select them again.'],
        ] : [
          ['Prêt à envoyer.', 'Donnez au fichier un titre clair, son type, sa date et son institution source. Retirez-le ici s’il ne doit pas accompagner cette mise à jour.'],
          ['Joindre un autre fichier.', 'Ajoutez d’autres preuves. La liste montre les fichiers déjà joints : inutile de les sélectionner à nouveau.'],
        ],
      }),
      list(en ? [
        'If the checks refuse the update, correct the fields and send again. Files already queued stay with the update.',
        'If your own change is already waiting for approval, edit it and resend. This replaces that waiting change instead of submitting the same file twice.',
        'Attached PDFs and photos preview directly inside the page, with <b>Download</b> as a separate action. The record and its evidence become current only after approval.',
      ] : [
        'Si les contrôles refusent la mise à jour, corrigez les champs puis renvoyez. Les fichiers déjà prêts restent joints.',
        'Si votre changement attend déjà une approbation, modifiez-le puis renvoyez. Il remplace le changement en attente sans envoyer le même fichier deux fois.',
        'Les PDF et photos joints s’affichent directement dans la page, avec <b>Télécharger</b> séparément. L’élément et ses preuves ne deviennent courants qu’après approbation.',
      ]),
    ],
  };
  const part = en ? 'Part 5 · Reading the views' : 'Partie 5 · Lire les vues';
  const gantt: Page[] = [
    {
      part, title: en ? 'Gantt chart: read the plan' : 'Diagramme de Gantt : lire le calendrier',
      blocks: [
        lead(en ? 'The Gantt chart shows when work is planned and whether it is on time. Everyone reads it; authorised contributors, reform leads and administrators may edit dates.' : 'Le diagramme montre quand le travail est prévu et s’il respecte les délais. Tous le lisent ; les points focaux habilités, responsables de réforme et administrateurs peuvent modifier les dates.'),
        fig('46-gantt', en ? 'The chart for Agricultural Finance (RA1).' : 'Le calendrier de la Finance agricole (RA1).', { w: 100, legend: en ? [
          ['Reform.', 'Choose a reform or Programme-wide milestones, then Apply.'],
          ['Weeks, Months, Quarters.', 'Change the scale. Scroll sideways through the calendar; the item names stay on the left.'],
          ['Edit dates.', 'Available only when you may propose changes to this reform.'],
        ] : [
          ['Réforme.', 'Choisissez une réforme ou les jalons de l’ensemble du programme, puis Appliquer.'],
          ['Semaines, Mois, Trimestres.', 'Changez l’échelle. Faites défiler le calendrier ; les noms restent à gauche.'],
          ['Modifier les dates.', 'Disponible seulement si vous pouvez proposer des changements pour cette réforme.'],
        ] }),
        list(en ? [
          'Activities are bars; milestones are diamonds. A line marks today. A dashed extension shows a forecast later than the plan.',
          'Workstreams contain instruments, then activities and milestones. Select an item’s name to open it.',
          'Ratings are also written in words. <b>How to read the chart</b> explains the symbols. Completed work keeps its dates.',
        ] : [
          'Les activités sont des barres et les jalons des losanges. Une ligne marque aujourd’hui. Une extension en pointillés montre une prévision après la date planifiée.',
          'Les axes contiennent les instruments, puis les activités et jalons. Sélectionnez le nom d’un élément pour l’ouvrir.',
          'Les évaluations sont aussi écrites. <b>Comment lire le diagramme</b> explique les symboles. Le travail achevé conserve ses dates.',
        ]),
      ],
    },
    {
      part, title: en ? 'Gantt chart: propose new dates' : 'Diagramme de Gantt : proposer de nouvelles dates',
      blocks: [
        who(en ? 'Contributors and reform leads for their reforms; programme administrators' : 'Points focaux et responsables de leurs réformes ; administrateurs du programme'),
        fig('47-gantt-dates', en ? 'Type a planned date, or move the item directly on the chart.' : 'Saisissez une date planifiée ou déplacez l’élément sur le diagramme.', { w: 90, legend: en ? [
          ['New date.', 'Press Enter on a chart item to type dates. This example moves a milestone by one week.'],
          ['Apply.', 'Keeps the proposal on this device. It does not change the approved plan.'],
        ] : [
          ['Nouvelle date.', 'Appuyez sur Entrée sur un élément du diagramme pour saisir les dates. Ici, un jalon est décalé d’une semaine.'],
          ['Appliquer.', 'Garde la proposition sur cet appareil. Le calendrier approuvé ne change pas encore.'],
        ] }),
        steps(en ? [
          'Select <b>Edit dates</b>. Drag an activity’s bar to move it, or either end to change its start or due date. Drag a milestone’s diamond to move its planned date.',
          'With the keyboard, Tab to an item. Arrow keys move it by a day; Shift and an arrow move it by a week. Enter opens the date fields.',
          'Use <b>Undo</b> for the last change or <b>Discard changes</b> for all unsent changes.',
          'Select <b>Review and send</b>. Until then the proposal stays on this device; no approver has received it.',
        ] : [
          'Sélectionnez <b>Modifier les dates</b>. Faites glisser une barre, ou ses extrémités pour changer le début ou l’échéance. Déplacez un losange pour changer la date planifiée d’un jalon.',
          'Au clavier, Tab atteint un élément. Les flèches le déplacent d’un jour ; Maj et une flèche, d’une semaine. Entrée ouvre les champs de date.',
          '<b>Annuler</b> retire le dernier changement ; <b>Abandonner les changements</b> retire toutes les propositions non envoyées.',
          'Sélectionnez <b>Vérifier et envoyer</b>. Jusque-là, la proposition reste sur cet appareil ; aucun approbateur ne l’a reçue.',
        ]),
      ],
    },
    {
      part, title: en ? 'Gantt chart: review, fix and send' : 'Diagramme de Gantt : vérifier, corriger et envoyer',
      blocks: [
        fig('48-gantt-review', en ? 'Review your changes before sending them.' : 'Vérifiez vos changements avant de les envoyer.', { w: 58, legend: en ? [
          ['What changed and what it affects.', 'Review the new dates, parent dates and stage warnings. Ticked parent items move too; untick any you want to leave alone.'],
          ['Before you send.', 'Fill missing details here. If a point cannot be fixed on the chart, its link opens the item in a new tab.'],
          ['Reason.', 'Say why planned dates change.'],
          ['Send to.', 'Choose the person who will approve or return the change.'],
        ] : [
          ['Changements et conséquences.', 'Vérifiez dates, éléments parents et avertissements d’étape. Les parents cochés bougent aussi ; décochez ceux à conserver.'],
          ['Avant d’envoyer.', 'Complétez les détails manquants ici. Si un point exige la fiche de l’élément, son lien l’ouvre dans un nouvel onglet.'],
          ['Motif.', 'Expliquez pourquoi les dates planifiées changent.'],
          ['Envoyer à.', 'Choisissez la personne qui approuvera ou renverra le changement.'],
        ], one: true }),
        note(en ? 'Only approval moves the plan' : 'Seule l’approbation modifie le calendrier', en ? 'Select <b>Send for approval</b>. The chart keeps the approved dates and shows <b>Change awaiting approval</b> with an amber dashed outline. If the checks refuse the send, correct the boxes here and send again: the dates and answers are retained.' : 'Sélectionnez <b>Envoyer pour approbation</b>. Le diagramme conserve les dates approuvées et montre le changement en attente avec un contour orange en pointillés. En cas de refus des contrôles, corrigez les champs ici puis renvoyez : dates et réponses sont conservées.'),
      ],
    },
  ];
  const connections: Page[] = [
    {
      part,
      title: en ? 'Connections: explore how records link' : 'Liens : explorer les relations entre éléments',
      blocks: [
        lead(
          en
            ? 'Connections draws the programme as a knowledge graph so you can trace how reforms, instruments, milestones, evidence, risks, decisions and institutions link.'
            : 'La vue Liens dessine le programme comme un graphe de connaissances pour suivre les relations entre réformes, instruments, jalons, preuves, risques, décisions et institutions.',
        ),
        fig(
          '49a-connections',
          en ? 'The Connections knowledge graph across all three reforms.' : 'Le graphe Liens pour les trois réformes.',
          {
            w: 96,
            legend: en
              ? [
                  ['All links or Gaps.', 'Switch between exploring every connection and spotting missing links (programme staff only).'],
                  ['Filter studio.', 'Narrow by reform, search live by ID or title, and switch individual record types on or off.'],
                  ['Knowledge graph.', 'Point at any node to illuminate its links and live readout; drag nodes or empty space to explore; select a node to open its inspector panel.'],
                  ['Zoom and labels.', 'Zoom in or out, reveal all labels (Aa), or reset the canvas and node positions.'],
                ]
              : [
                  ['Tous les liens ou Lacunes.', 'Passez de l’exploration complète au repérage des liens manquants (personnel du programme).'],
                  ['Filtres.', 'Filtrez par réforme, cherchez en direct par identifiant ou titre, et activez ou masquez chaque type d’élément.'],
                  ['Graphe de connaissances.', 'Survolez un nœud pour éclairer ses liens et lire sa fiche en direct ; faites glisser pour explorer ; sélectionnez un nœud pour ouvrir son panneau.'],
                  ['Zoom et étiquettes.', 'Agrandissez, réduisez, affichez toutes les étiquettes (Aa) ou réinitialisez la vue.'],
                ],
          },
        ),
        list(
          en
            ? [
                'Selecting a node opens its side panel with grouped links, <b>Open the record</b> and <b>Show only what is near this</b> (within two hops).',
                'Below the graph, the same records appear as a sortable, accessible table that works on phones and without JavaScript.',
              ]
            : [
                'Sélectionner un nœud ouvre son panneau latéral avec ses liens regroupés, <b>Ouvrir l’élément</b> et <b>Afficher seulement ce qui est proche</b> (à deux liens).',
                'Sous le graphe, les mêmes éléments figurent dans un tableau accessible qui fonctionne sur téléphone et sans JavaScript.',
              ],
        ),
      ],
    },
    {
      part,
      title: en ? 'Connections: spot missing links (Gaps)' : 'Liens : repérer les lacunes',
      blocks: [
        who(en ? 'Programme staff (administrators, reform leads, M&E officers and internal viewers)' : 'Personnel du programme (administrateurs, responsables de réforme, suivi-évaluation et lecteurs internes)'),
        fig(
          '49b-connections-gaps',
          en ? 'The Gaps view rings every record that is missing a link.' : 'La vue Lacunes entoure chaque élément auquel il manque un lien.',
          {
            w: 92,
            legend: en
              ? [
                  ['Gap filters.', 'Select a gap type to isolate only those records on the graph and in the table below.'],
                  ['Amber rings.', 'Records with a gap stay illuminated while complete links step back. Select any ringed node to inspect its gap and rule link.'],
                ]
              : [
                  ['Filtres de lacunes.', 'Sélectionnez un type de lacune pour isoler ces éléments sur le graphe et dans le tableau ci-dessous.'],
                  ['Anneaux orange.', 'Les éléments avec lacune restent éclairés. Sélectionnez un nœud entouré pour lire sa lacune et la règle associée.'],
                ],
          },
        ),
        table(
          en ? ['Gap', 'What it means'] : ['Lacune', 'Ce que cela signifie'],
          en
            ? [
                ['No evidence / Complete, with no evidence', 'An open or completed deliverable, activity or milestone has no supporting evidence linked yet (rule B09 when complete).'],
                ['No institutional owner', 'An open workstream, deliverable, activity or milestone has no institutional owner recorded or inherited.'],
                ['Linked only to a reform', 'An open risk or decision is tied only to a broad reform (RA1–RA3) and not yet linked to a specific workstream, deliverable, activity or milestone.'],
                ['Linked to nothing', 'Evidence, a risk or a decision has zero links to any record (rule B16 for evidence).'],
              ]
            : [
                ['Aucune preuve / Terminé, sans preuve', 'Un livrable, une activité ou un jalon ouvert ou achevé n’a encore aucune preuve liée (règle B09 lorsqu’il est terminé).'],
                ['Aucune institution responsable', 'Un axe, livrable, activité ou jalon ouvert n’a aucune institution responsable enregistrée ni héritée.'],
                ['Lié seulement à une réforme', 'Un risque ou une décision ouvert est rattaché uniquement à une réforme (RA1–RA3), sans lien vers un axe, livrable, activité ou jalon précis.'],
                ['Lié à rien', 'Une preuve, un risque ou une décision n’a aucun lien avec un autre élément (règle B16 pour une preuve).'],
              ],
          [34, 66],
        ),
        note(
          en ? 'Advisory view' : 'Vue indicative',
          en
            ? 'Gaps highlight missing linkages to strengthen programme traceability; the data quality checks still decide whether an update passes. Government counterparts see only All links for their own reforms.'
            : 'Les lacunes signalent les liens manquants pour renforcer la traçabilité ; les contrôles de qualité décident toujours de la recevabilité. La partie gouvernementale voit uniquement Tous les liens pour ses propres réformes.',
        ),
      ],
    },
  ];
  const result = [...pages];
  const frameAt = result.findIndex((page) => page.title === (en ? 'The screen: a menu on the left, a bar at the top' : "L'écran : un menu à gauche, une barre en haut"));
  result.splice(frameAt + 1, 0, home);
  const evidenceAt = result.findIndex((page) => page.title === (en ? 'Next action, blockers and evidence' : 'Prochaine action, blocages et preuves'));
  result.splice(evidenceAt + 1, 0, evidence);
  const risksAt = result.findIndex((page) => page.title === (en ? 'Risks and bottlenecks' : "Risques et goulots d'étranglement"));
  result.splice(risksAt, 0, ...gantt, ...connections);
  return result;
}
