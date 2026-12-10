# Déclaration d'accessibilité : Tableau de bord des réformes de la Composante 1

**Statut : PROJET à relire par Adam Smith International (ASI). Non publié.** Les points marqués
**[À confirmer par ASI]** doivent d'abord recevoir une réponse. Le tableau de bord n'a pas encore
fait l'objet d'un audit indépendant ; ce projet ne prétend donc pas qu'il respecte entièrement une
norme. La version anglaise fait foi en cas de différence.

---

Cette déclaration s'applique au Tableau de bord des réformes de la Composante 1, à l'adresse
ggpdashboard.org, y compris ses pages de connexion, les guides d'utilisation et la visite guidée.

Nous voulons que le plus grand nombre de personnes puisse l'utiliser. Vous devriez pouvoir :

- l'utiliser en français ou en anglais, et changer de langue à tout moment
- agrandir l'affichage sans devoir faire défiler la page horizontalement : les pages s'adaptent
  jusqu'à la largeur d'un téléphone
- parcourir chaque page au clavier seul, en commençant par un lien « Aller au contenu principal »
- l'utiliser avec un lecteur d'écran : les pages ont des titres et des repères, les boutons et les
  liens sont nommés, et la plupart des graphiques ont une description textuelle
- choisir des couleurs claires ou sombres, et désactiver les animations en réglant votre appareil
  pour réduire les mouvements
- l'utiliser sans JavaScript : formulaires, approbations et recherche fonctionnent toujours
- l'utiliser avec une connexion mobile lente : les pages restent légères

## Comment nous le testons

Chaque modification du tableau de bord déclenche des contrôles automatiques, notamment :

- le contraste du texte sur son fond, d'au moins 4,5 pour 1, en mode clair et en mode sombre
- environ 470 contrôles vérifiant que boutons, liens et champs ont un nom qu'un lecteur d'écran
  peut annoncer
- l'utilisation au clavier des menus, des panneaux latéraux et des formulaires ; le focus entre
  dans un panneau quand il s'ouvre et y reste jusqu'à sa fermeture
- le fonctionnement des pages sans JavaScript et dans un budget de poids sur une connexion lente
- l'arrêt des animations quand l'appareil demande de réduire les mouvements

Ces contrôles ne remplacent pas un test complet selon les Règles pour l'accessibilité des contenus
Web (WCAG) 2.2 de niveau AA par un spécialiste de l'accessibilité, qui n'a pas encore été réalisé.
**[À confirmer par ASI : si un audit indépendant sera commandé, et quand.]**

## Ce que nous savons ne pas être entièrement accessible

- **Les guides d'utilisation (PDF)** ne sont pas balisés pour les lecteurs d'écran : l'ordre de
  lecture et les titres peuvent ne pas être annoncés. Un guide rapide léger en HTML est disponible
  directement sur `/guide` en plus des pages d'aide complètes sur `/help` (moins de 50 Ko,
  accessible aux lecteurs d'écran). Nous prévoyons de produire des PDF balisés.
- **La vidéo de la visite** a des sous-titres en anglais et en français. Deux courtes cartes (la
  page d'accueil et l'installation de l'application) n'ont pas de narration : leurs mots sont à
  l'écran et dans les sous-titres. Il n'y a pas d'audiodescription.
- **Le modèle d'importation groupée (Excel)** peut être difficile à utiliser avec un lecteur
  d'écran. Toute modification qu'il permet peut aussi se faire élément par élément dans le tableau
  de bord.
- **Certains graphiques** (par exemple la carte de chaleur des risques et les repères d'étape)
  transmettent du sens par la couleur en plus du texte ; nous ne les avons pas encore tous vérifiés
  avec un lecteur d'écran.

## Commentaires et contact

Si quelque chose est difficile à utiliser, ou si vous avez besoin d'une information dans un autre
format, contactez **[À confirmer par ASI : adresse e-mail]**. Nous répondrons sous
**[À confirmer par ASI : nombre]** jours ouvrables.

## Informations techniques

Le Tony Blair Institute for Global Change gère le tableau de bord pour le Programme de croissance
verte, dirigé par Adam Smith International avec un financement du ministère britannique des
Affaires étrangères, du Commonwealth et du Développement.

**État de conformité.** Pas encore évalué entièrement selon les WCAG 2.2 AA. Les problèmes connus
sont listés ci-dessus. **[À mettre à jour après l'audit.]**

## Préparation de cette déclaration

Cette déclaration a été préparée le **[date de publication]**, à partir des contrôles automatiques
du tableau de bord et d'une revue par l'équipe du tableau de bord. Elle sera revue après l'audit
indépendant, et au moins une fois par an.
