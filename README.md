# Prospection Viticole — Hérault (34)

Application web cartographique **mobile-first (PWA)** conçue de A à Z pour la prospection terrain des exploitations et établissements viticoles du département de l'Hérault (34).

🔗 **Accéder à l'application :** [https://flafage.github.io/prospection-viticole-herault/](https://flafage.github.io/prospection-viticole-herault/)

---

## Genèse & Architecture du projet

Ce projet couvre l'intégralité de la chaîne de valeur, de la collecte de données publiques jusqu'à une application mobile connectée à une base de données temps réel, **le tout hébergé gratuitement (0 €)** :

1. **Extraction & enrichissement des données (R / Quarto)** : constitution d'une base départementale de plus de **15 000 établissements viticoles géolocalisés** (`base_viticole_herault_pac.xlsx`) croisant le répertoire SIRENE et les montants d'aides PAC (FEAGA / FEADER).
2. **Optimisation & compression (Python)** : transformation du fichier Excel en un fichier JSON compact et indexé (`data/domaines.json`) pour garantir un chargement quasi instantané sur smartphone, même sur réseau mobile limité.
3. **Cartographie WebGL & UX Terrain (HTML / CSS / JS)** : interface légère sans framework lourd, reposant sur **MapLibre GL JS** et les flux officiels de la **Géoplateforme IGN**, pensée pour une utilisation à une main sur le terrain.
4. **Backend Serverless & Temps Réel (Firebase)** : authentification Google, stockage cloud partagé des visites sur **Cloud Firestore**, mode hors-ligne natif pour les zones blanches et sécurisation par règles serveur.

---

## Fonctionnalités principales

### Cartographie & exploration terrain
- **Rendu WebGL haute performance** : affichage fluide et *clustering* dynamique des 15 000+ établissements avec code couleur selon le potentiel PAC et le statut de visite.
- **Fonds de carte IGN Géoplateforme** (sans clé API) : bascule instantanée entre *Plan épuré*, *Plan IGN* et *Vue Satellite* haute résolution.
- **Géolocalisation & navigation GPS** : suivi de la position en temps réel, calcul de la distance à vol d'oiseau jusqu'au domaine, gestion de plusieurs établissements à une même adresse, et ouverture directe de l'itinéraire sur **Google Maps**, **Waze** ou **Apple Plans**.

### Recherche & filtres multicritères combinables
- **Recherche instantanée** par commune (avec recadrage automatique sur la zone) ou par nom de domaine / enseigne / SIREN.
- **Suivi de prospection** : *Toutes*, *À visiter*, *Visitées*.
- **Activité (Codes NAF)** : `01.21Z` (Culture de la vigne), `11.02B` (Vinification), `11.02A` (Vins effervescents).
- **Potentiel aides PAC** : Tous, bénéficiaires PAC, `≥ 10 k€`, `≥ 50 k€`, non-bénéficiaires.
- **Périmètre « Autour de moi »** : filtrage dynamique dans un rayon de `5`, `10`, `20` ou `30 km` autour du GPS avec tracé du cercle sur la carte.
- **Filtre juridique** : affichage des *sièges sociaux uniquement* ou de l'ensemble des établissements.

### Suivi des visites cloud, mode hors-ligne & exports
- **Connexion Google sécurisée (Firebase Auth)** : la carte reste consultable librement et la connexion déverrouille le suivi partagé.
- **Synchronisation temps réel (Cloud Firestore)** : marquage d'un domaine comme visité (date et utilisateur enregistrés) et prise de notes de terrain avec sauvegarde automatique.
- **Résilience hors-ligne native** : grâce au cache persistant de Firestore, les visites cochées et notes saisies en zone blanche (vignes, chais) sont stockées localement puis synchronisées automatiquement dès le retour de la 4G.
- **Portabilité des données** : **Export CSV** (formaté pour Excel) des exploitations visitées avec leurs notes, et **Sauvegarde / Import JSON** directement vers le cloud.

### Expérience mobile (PWA)
- Interface *responsive* adaptée aux encoches mobiles (`safe-area`), tiroir de détail ancré en bas sur smartphone et icônes sur mesure (`180`, `192`, `512 px` + favicon SVG) pour une installation directe sur l'écran d'accueil iOS et Android.

---

## Sécurité & modèle économique (0 €)

- **Hébergement statique gratuit** sur GitHub Pages + **Firebase plan Spark** (gratuit, sans carte bancaire et sans mise en veille).
- **Protection côté serveur (Firestore Security Rules)** : la lecture et l'écriture dans la collection `visites` sont strictement restreintes à une liste blanche d'adresses Gmail vérifiées.
- **Restriction des accès** : connexion Google limitée aux domaines autorisés (`flafage.github.io`) et clé API restreinte aux sites web du projet dans Google Cloud.

---

## Guide rapide sur téléphone

1. **Installer le raccourci (PWA) :**
   - **iPhone (Safari)** : ouvrir l'URL → bouton **Partager** → **Sur l'écran d'accueil**.
   - **Android (Chrome)** : ouvrir l'URL → menu **⋮** → **Ajouter à l'écran d'accueil**.
2. **Activer la synchronisation cloud** : cliquer sur **Connexion** en haut de l'écran avec un compte Google autorisé (le voyant passe au vert : *Synchronisé*).
3. **Activer le GPS** : appuyer sur le bouton cible en bas à droite pour afficher sa position, les distances et utiliser le filtre de rayon.

---

## Stack technique & arborescence

| Couche | Technologies utilisées |
| :--- | :--- |
| **Data Engineering** | R, Quarto (`.qmd`), Python (`openpyxl`, `Pillow`) |
| **Front-end & Cartographie** | HTML5, CSS3, JavaScript (ES Modules), MapLibre GL JS, IGN Géoplateforme (WMTS) |
| **Backend Serverless** | Firebase Authentication (Google), Cloud Firestore (persistance hors-ligne) |
| **Déploiement** | GitHub Codespaces, GitHub Pages |

```text
prospection-viticole-herault/
├── index.html                      # Interface cartographique et barre d'authentification
├── manifest.json                   # Manifeste PWA (installation écran d'accueil)
├── css/
│   └── style.css                   # Design responsive mobile-first
├── js/
│   └── app.js                      # Carte MapLibre, filtres, GPS, Auth Google & Firestore
├── data/
│   └── domaines.json               # Base viticole optimisée (15 000+ établissements)
├── icons/                          # Icônes PWA (180, 192, 512 px) et favicon SVG
├── scripts/
│   ├── build_data.py               # Pipeline Excel -> data/domaines.json
│   └── build_icons.py              # Génération programmatique des icônes PWA
├── base_viticole_herault_pac.xlsx  # Jeu de données source (SIRENE + aides PAC)
└── extraction.qmd                  # Script Quarto/R d'extraction et croisement des sources