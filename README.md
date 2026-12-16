# Veille stratégique indépendante — Norauto

Tableau de bord statique en HTML, CSS et JavaScript pour centraliser des informations publiques sur les environnements technologique, concurrentiel, e-réputationnel et commercial de Norauto. Le site est indépendant, à vocation pédagogique et non affilié à Norauto ou Mobivia.

## Ce que fait l’outil

- Affiche les informations enregistrées dans `data/articles.json`, par ordre chronologique décroissant.
- Filtre par mot-clé, catégorie, période, niveau de fiabilité et concurrent ; trie par date ou score et exporte les résultats visibles en CSV.
- Présente des indicateurs, deux graphiques Chart.js, les statuts des flux et une synthèse hebdomadaire.
- Collecte une fois par jour les flux RSS publics déclarés dans `data/sources.json`, détecte les doublons par URL normalisée, conserve les archives et publie le site.
- Ne transforme pas une collecte RSS en information confirmée : tout nouvel élément est un candidat non évalué. Les analyses stratégiques n’incluent que des éléments notés et validés.

Les flux d’actualité reposent sur les flux RSS publics de Google Actualités, qui renvoient à des éditeurs tiers. Le nom de la publication d’origine est utilisé lorsqu’il est transmis dans le flux ; sinon, la source est identifiée comme le flux. Les liens mènent à l’article d’origine. Ce dispositif ne collecte pas directement les avis Google ou Trustpilot et n’essaie pas de contourner leurs accès : ces services apparaissent comme références, et les témoignages doivent être recueillis par une méthode autorisée.

## Déploiement gratuit sur GitHub Pages

1. Dans le dépôt, ouvrez **Settings → Pages**.
2. Dans **Build and deployment**, choisissez **GitHub Actions** comme source. Aucun secret API n’est requis pour les flux actuels.
3. Ouvrez **Actions → Collecte quotidienne et publication**, puis **Run workflow** pour lancer le premier déploiement et la première collecte.
4. Attendez la réussite des tâches `collect-and-build` et `deploy`. L’URL publique apparaît dans **Settings → Pages** et dans le résumé du déploiement.

Le workflow s’exécute ensuite chaque jour à 05:17 UTC (06:17 en heure d’hiver, 07:17 en heure d’été en France). GitHub peut décaler les tâches planifiées en période de charge. Le bouton **Actualiser** recharge les fichiers publiés ; il ne déclenche pas l’automatisation GitHub Actions.

Le workflow a besoin des permissions `contents: write` pour enregistrer les résultats et `pages: write` / `id-token: write` pour publier. Elles sont déclarées dans `.github/workflows/veille.yml`. Vérifiez **Settings → Actions → General → Workflow permissions** si le dépôt a des restrictions supplémentaires. Les articles et états de flux sont commités dans l’historique public de ce dépôt ; ne placez aucune donnée privée dans les flux ni dans les JSON.

## Sources et données

- Modifier `data/sources.json` pour ajouter ou retirer des flux RSS publics. Chaque entrée de `feeds` exige un `id` stable, un `name`, une URL, et une catégorie parmi `technologique`, `concurrentielle`, `e-reputation` ou `commerciale`.
- La liste `sources` est un répertoire de références pour les vérifications, pas une affirmation que chaque site a été collecté.
- `scripts/collect.py` conserve les résultats existants si un flux échoue. Son état (`ok` ou `error`) et la date du dernier essai sont visibles sur le site. Un échec de flux n’efface pas la dernière actualisation réussie.
- Les données brutes sont ajoutées sans date, auteur, résumé ni source inventés : les champs absents restent vides. Les éléments plus anciens que 90 jours sont conservés et marqués comme archives.
- La collecte RSS seule ne confirme ni l’exactitude ni la pertinence stratégique d’un article. Vérifiez le contenu sur la source originale et croisez les informations importantes avec des sources indépendantes.

### Évaluer et publier un article

Chaque critère — auteur, date, source, proposition et intention — reçoit une note de 0 à 2 par pas de 0,5, accompagnée d’une justification. La somme donne le score sur 10. Les évaluations sont disponibles pour les éléments affichés via **Évaluer manuellement les critères** ; elles sont stockées dans le `localStorage` du navigateur qui les saisit et ne sont donc pas partagées. Pour publier une évaluation et la rendre persistante pour tous :

1. Vérifiez la source originale et complétez dans `data/articles.json` les champs `potentialImpact`, `opportunities` et `threats` si les preuves le permettent.
2. Renseignez chacune des cinq propriétés d’`assessment` sous la forme `{"score": 1.5, "reason": "Justification vérifiable…"}`. N’attribuez pas un score élevé si les preuves manquent.
3. Calculez `score` comme la somme des cinq notes, puis passez `verificationStatus` à `"verified"` uniquement après la vérification éditoriale.
4. Committez les changements. Le score de l’interface est recalculé à partir des critères ; un candidat incomplet reste « À évaluer ».

Les communications d’entreprise ne sont pas présumées neutres. Les avis clients sont des témoignages et ne suffisent pas à établir un fait général. Le barème détaillé est aussi disponible dans la section **Méthodologie de fiabilité** du site.

## Développement local

Python 3.10+ est nécessaire pour le collecteur. Depuis la racine du dépôt :

```bash
python -m pip install -r requirements.txt
python scripts/collect.py
python -m http.server 8000
```

Ouvrez ensuite `http://localhost:8000`. Le collecteur n’utilise pas de clé API. Pour de nouvelles sources avec authentification, utiliser les GitHub Secrets dans le workflow et ne jamais exposer de secret dans le code livré à GitHub Pages.

## Arborescence

```text
.
├── .github/workflows/veille.yml
├── data/articles.json
├── data/sources.json
├── scripts/collect.py
├── index.html
├── script.js
├── style.css
└── requirements.txt
```
