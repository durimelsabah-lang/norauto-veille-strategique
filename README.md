# Veille stratégique indépendante — Norauto

Tableau de bord statique en HTML, CSS et JavaScript qui collecte et analyse automatiquement des publications publiques relatives aux environnements technologique, concurrentiel, e-réputationnel et commercial de Norauto. Le site est indépendant, à vocation pédagogique et non affilié à Norauto ou Mobivia.

## Ce que fait l’outil

- Affiche les informations enregistrées dans `data/articles.json`, par ordre chronologique décroissant.
- Filtre par mot-clé, catégorie, période, niveau de fiabilité et concurrent ; trie par date ou score et exporte les résultats visibles en CSV.
- Présente des indicateurs, deux graphiques Chart.js, les statuts des flux et une synthèse hebdomadaire.
- Collecte quotidiennement les flux RSS publics de `data/sources.json`, suit les liens publics vers les pages originales, extrait les métadonnées et le texte accessible, détecte les doublons et conserve les archives.
- Note automatiquement les cinq critères (auteur, date, source, proposition, intention), avec des justifications et des limites propres à chaque article. Le score global est la somme des cinq notes par pas de 0,5.
- Utilise des règles prudentes sans clé IA ; une API compatible OpenAI peut enrichir les critères sémantiques, le résumé et les pistes d’opportunité/menace lorsque des preuves sont disponibles.
- Publie automatiquement les JSON mis à jour sur GitHub Pages après chaque collecte réussie.

Les flux d’actualité reposent sur des flux RSS publics Google Actualités et renvoient à des éditeurs tiers. Le nom de la publication d’origine est utilisé lorsqu’il est fourni ; sinon, le flux est signalé comme agrégateur. Les pages soumises à connexion, paiement, blocage ou restriction ne sont pas contournées : leur contenu est marqué inaccessible et le score de proposition est réduit. Le projet ne collecte pas directement les avis privés Google/Trustpilot.

## Déploiement gratuit sur GitHub Pages

1. Dans le dépôt, ouvrez **Settings → Pages** et sélectionnez **GitHub Actions** comme source dans **Build and deployment**.
2. Si vous activez l’analyse sémantique, configurez le secret `AI_API_KEY` (voir ci-dessous). Sans ce secret, la collecte et l’évaluation par règles fonctionnent quand même.
3. Ouvrez **Actions → Veille quotidienne et publication**, puis **Run workflow** pour lancer la première collecte, l’analyse et la publication.
4. Attendez la réussite des tâches `collect-and-build` et `deploy`. L’URL publique apparaît dans **Settings → Pages** et dans le résumé du déploiement.

Le workflow vérifie l’heure locale `Europe/Paris` et collecte à **08 h**, en hiver comme en été. Il est planifié à 06 h et 07 h UTC afin de couvrir le changement d’heure ; l’exécution qui ne correspond pas à 08 h en France s’arrête immédiatement. GitHub peut décaler les tâches planifiées en période de charge. Le bouton **Actualiser** recharge les fichiers publiés ; il ne déclenche pas GitHub Actions.

Le workflow a besoin de `contents: write` pour enregistrer les résultats et de `pages: write` / `id-token: write` pour publier. Ces permissions sont déclarées dans `.github/workflows/veille.yml`. Les articles et états de flux sont commités dans l’historique public du dépôt ; ne placez aucune donnée privée dans les JSON.

## Configurer l’API d’IA (facultatif, recommandé)

Les notes de base et leurs justifications sont calculées sans service externe. Pour l’analyse sémantique :

1. Dans **Settings → Secrets and variables → Actions → New repository secret**, créez `AI_API_KEY` avec une clé d’API valide. Ne la mettez jamais dans les fichiers du site.
2. Par défaut, le moteur utilise l’API OpenAI (`https://api.openai.com/v1`) et le modèle `gpt-4o-mini`.
3. Pour un endpoint compatible OpenAI différent, ajoutez la variable de dépôt `AI_API_BASE_URL` (par exemple `https://models.github.ai/inference`) et `AI_MODEL` (par exemple `openai/gpt-4o-mini`). Le jeton GitHub Models doit avoir les droits d’inférence nécessaires. Pour Gemini, indiquez l’endpoint OpenAI-compatible et le nom du modèle attendus par votre compte.
4. Lancez manuellement **Actions → Veille quotidienne et publication → Run workflow**. Les réponses IA ne remplacent les notes de règles que si une courte preuve fournie correspond au texte récupéré ; une indisponibilité du service conserve les notes de règles et apparaît dans le journal d’action.

L’accès aux secrets de ce dépôt dépend des autorisations de l’installation GitHub utilisée. Si `AI_API_KEY` n’est pas disponible pour le workflow, ajoutez-le vous-même dans les paramètres ci-dessus. La clé n’est jamais transmise au navigateur ni incluse dans l’artefact Pages.

## Sources et données

- Modifier `data/sources.json` pour ajouter ou retirer des flux RSS publics. Chaque entrée de `feeds` exige un `id` stable, un `name`, une URL, et une catégorie parmi `technologique`, `concurrentielle`, `e-reputation` ou `commerciale`.
- La liste `sources` est un répertoire de références pour les vérifications, pas une affirmation que chaque site a été collecté.
- `scripts/collect.py` conserve les résultats existants si un flux échoue. Son état (`ok` ou `error`) et la date du dernier essai sont visibles sur le site. Un échec de flux n’efface ni les articles ni la dernière actualisation réussie.
- Les données brutes sont ajoutées sans date, auteur, résumé ni source inventés : les champs absents restent vides. Les éléments plus anciens que 90 jours sont conservés et marqués comme archives.
- Le moteur de pages ne conserve pas le texte intégral des articles. Il conserve les métadonnées, le résumé court, les notes et de brefs indices pour expliquer chaque note.
- Les liens, dates, auteurs et contenus indisponibles restent signalés comme tels ; le collecteur n’essaie pas de contourner les règles d’accès des éditeurs.

### Comment les notes sont établies

- **Auteur :** absence = 0,5/2 ; nom identifié sans qualification prouvée = 1/2. L’IA ne peut augmenter ce score que si le texte contient une preuve courte de l’expertise.
- **Date :** moins de 7 jours = 2 ; 7–30 = 1,5 ; 31–90 = 1 ; plus de 90 = 0,5 ; date absente/future = 0. Une étude annuelle peut être mieux notée, mais sa validité actuelle n’est pas présumée.
- **Source :** référentiel de sources et type de publication ; source institutionnelle = 2, média spécialisé = 1,5, entreprise ou témoignage = 1, source inconnue = 0,5, source absente = 0. Un rapprochement de titres dans les flux n’est pas considéré comme une corroboration factuelle indépendante.
- **Proposition :** indices explicites de texte complet, de chiffres, de méthode et de sources ; si seul un titre/résumé court est disponible, score de 0,5. Ces indices ne prouvent pas la véracité externe.
- **Intention :** repérage de mentions sponsorisées, commerciales et de la nature de l’éditeur ; absence de preuve sur les intérêts ou biais = note prudente. Aucune accusation de manipulation n’est générée sans élément explicite.

Chaque critère comprend sa note, une justification et l’indice disponible. Les scores couleurs suivent les seuils affichés sur le site. L’IA analyse uniquement le contenu fourni, sans recherche indépendante ; les éventuels recoupements viennent des titres présents dans le corpus et restent explicitement qualifiés. Un score automatique n’est pas une certification factuelle. Le détail est consultable sur chaque carte et dans la section **Méthodologie de fiabilité**.

## Développement local

Python 3.10+ est nécessaire pour le collecteur. Depuis la racine du dépôt :

```bash
python -m pip install -r requirements.txt
python scripts/collect.py
python -m http.server 8000
```

Ouvrez ensuite `http://localhost:8000`. Les règles automatiques ne nécessitent aucune clé. Pour une analyse IA locale, définissez `AI_API_KEY` dans l’environnement sans la committer.
Les tests ciblés s’exécutent avec `python -m unittest discover -s tests -v`.

## Arborescence

```text
.
├── .github/workflows/veille.yml
├── data/articles.json
├── data/sources.json
├── scripts/collect.py
├── tests/test_collect.py
├── index.html
├── script.js
├── style.css
└── requirements.txt
```
