# Prospection Viticole — Hérault (34)

Application web cartographique **mobile-first** dédiée à la prospection des exploitations et établissements viticoles du département de l'Hérault (34).

🔗 **Accéder à l'application en ligne :** [https://flafage.github.io/prospection-viticole-herault/](https://flafage.github.io/prospection-viticole-herault/)

---

## Fonctionnalités

- **Cartographie WebGL fluide (MapLibre GL JS)** : affichage et regroupement dynamique (*clustering*) de plus de 15 000 établissements viticoles géolocalisés.
- **Fonds de carte IGN Géoplateforme** (sans clé API) : bascule instantanée entre *Plan épuré*, *Plan IGN* et *Vue Satellite* haute résolution.
- **Recherche & filtres multicritères en temps réel** :
  - Recherche instantanée par commune (ex. *Béziers*, *Pézenas*…) ou par nom de domaine / SIREN.
  - **Codes NAF** : `01.21Z` (Culture de la vigne), `11.02B` (Vinification), `11.02A` (Fabrication de vins effervescents).
  - **Potentiel aides PAC** : Tous, bénéficiaires PAC, `≥ 10 k€`, `≥ 50 k€`, non-bénéficiaires.
  - **Rayon « Autour de moi »** : filtrage dans un périmètre de `5`, `10`, `20` ou `30 km` autour de la position GPS.
  - Option **Sièges sociaux uniquement**.
- **Navigation terrain & GPS** :
  - Géolocalisation en temps réel du commercial et calcul automatique de la distance jusqu'au domaine.
  - Fiche établissement adaptée au mobile (gestion de plusieurs établissements à une même adresse, effectifs, détail FEAGA/FEADER) avec lancement direct de l'itinéraire sur **Google Maps**, **Waze** ou **Apple Plans**.
- **Suivi des visites hors-ligne (`localStorage`)** :
  - Marquage d'une exploitation comme **visitée** (avec date et prise de notes sauvegardée automatiquement).
  - Distinction visuelle sur la carte et filtre dédié (*Toutes* / *À visiter* / *Visitées*).
  - **Export CSV** des visites pour les comptes-rendus, et **Sauvegarde / Restauration JSON** pour transférer son suivi.

---

## Guide rapide sur téléphone (PWA)

1. **Créer le raccourci sur l'écran d'accueil :**
   - **iPhone (Safari)** : ouvrir l'URL → bouton **Partager** → **Sur l'écran d'accueil**.
   - **Android (Chrome)** : ouvrir l'URL → menu **⋮** → **Ajouter à l'écran d'accueil**.
2. **Autoriser le GPS** au premier clic sur le bouton cible (en bas à droite) pour activer le suivi de position et les filtres de rayon.
3. **Sauvegarder son suivi :** les visites et notes étant enregistrées localement dans le navigateur du téléphone, penser à utiliser **Export CSV visites** ou **Sauvegarder** (en bas du panneau *Filtres*) avant de vider le cache ou changer d'appareil.

---

## Architecture du projet

```text
prospection-viticole-herault/
├── index.html                      # Interface cartographique principale
├── manifest.json                   # Configuration PWA (raccourci mobile)
├── css/
│   └── style.css                   # Design responsive mobile-first
├── js/
│   └── app.js                      # Carte MapLibre, filtres, GPS et suivi localStorage
├── data/
│   └── domaines.json               # Base viticole allégée servie à l'application
├── icons/                          # Icônes PWA (180, 192, 512 px) et favicon SVG
├── scripts/
│   ├── build_data.py               # Conversion Excel -> data/domaines.json
│   └── build_icons.py              # Génération des icônes de l'application
├── base_viticole_herault_pac.xlsx  # Base source (SIRENE + aides PAC)
└── extraction.qmd                  # Pipeline Quarto/R d'extraction des données sources