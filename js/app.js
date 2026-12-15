import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAh0WfkpfKIDBJdXRDPZLCE6IdTBEFeMnA",
  authDomain: "prospection-viti-34.firebaseapp.com",
  projectId: "prospection-viti-34",
  storageBucket: "prospection-viti-34.firebasestorage.app",
  messagingSenderId: "362079477777",
  appId: "1:362079477777:web:20709d6758fc39af9e91b0"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
auth.languageCode = "fr";

let db;
try {
  db = initializeFirestore(firebaseApp, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch {
  db = getFirestore(firebaseApp);
}

const NAF_LABELS = {
  "01.21Z": "Culture de la vigne",
  "11.02A": "Vins effervescents",
  "11.02B": "Vinification"
};

const EFFECTIFS_LABELS = {
  "NN": "Non employeur / NR",
  "00": "0 salarié",
  "01": "1 à 2 salariés",
  "02": "3 à 5 salariés",
  "03": "6 à 9 salariés",
  "11": "10 à 19 salariés",
  "12": "20 à 49 salariés",
  "21": "50 à 99 salariés",
  "22": "100 à 199 salariés",
  "31": "200 à 249 salariés",
  "32": "250 à 499 salariés",
  "41": "500 à 999 salariés"
};

const state = {
  allData: [],
  filteredData: [],
  communeIndex: new Map(),
  selectedNafs: new Set(["01.21Z", "11.02B", "11.02A"]),
  pacMode: "all",
  visitFilter: "all",
  radiusKm: 0,
  siegeOnly: true,
  selectedCommune: null,
  userPos: null,
  watchId: null,
  selectedStack: [],
  stackIdx: 0,
  visits: {},
  user: null,
  accessDenied: false
};

let map;
let toastTimer;
let unsubscribeVisits = null;
let noteSaveTimer = null;
let pendingNoteDomaine = null;

/* ---------- Authentification & Synchronisation Firestore ---------- */

function getDomaineId(d) {
  return String(d.st || `${d.s}_${d.lat}_${d.lon}`).replace(/\//g, "_");
}

function updateAuthUI(statusLabel = "", statusState = "offline") {
  const dot = document.getElementById("syncDot");
  const text = document.getElementById("authStatusText");
  const loginBtn = document.getElementById("googleLoginBtn");
  const logoutBtn = document.getElementById("googleLogoutBtn");

  dot.className = `sync-dot ${statusState}`;

  if (!state.user) {
    text.textContent = "Suivi cloud non connecté";
    loginBtn.classList.remove("hidden");
    logoutBtn.classList.add("hidden");
    return;
  }

  loginBtn.classList.add("hidden");
  logoutBtn.classList.remove("hidden");
  const label = state.user.displayName
    ? state.user.displayName.split(" ")[0]
    : state.user.email;
  text.textContent = statusLabel ? `${label} · ${statusLabel}` : label;
}

function stopVisitsSubscription() {
  if (unsubscribeVisits) {
    unsubscribeVisits();
    unsubscribeVisits = null;
  }
}

function subscribeVisits() {
  stopVisitsSubscription();
  if (!state.user) return;

  updateAuthUI("Synchronisation…", "pending");

  unsubscribeVisits = onSnapshot(
    collection(db, "visites"),
    { includeMetadataChanges: true },
    (snapshot) => {
      const nextVisits = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        nextVisits[docSnap.id] = {
          date: data.date || "",
          note: data.note || "",
          updatedBy: data.updatedBy || ""
        };
      });

      state.visits = nextVisits;
      state.accessDenied = false;

      if (snapshot.metadata.hasPendingWrites) {
        updateAuthUI("En attente de réseau", "pending");
      } else if (snapshot.metadata.fromCache) {
        updateAuthUI("Mode hors-ligne", "pending");
      } else {
        updateAuthUI("Synchronisé", "online");
      }

      applyFilters();

      const sheet = document.getElementById("detailSheet");
      const noteInput = document.getElementById("visitNoteInput");
      if (!sheet.classList.contains("hidden") && document.activeElement !== noteInput) {
        renderSelectedDomaine();
      }
    },
    (err) => {
      console.error("Erreur Firestore :", err);
      if (err.code === "permission-denied") {
        state.accessDenied = true;
        state.visits = {};
        updateAuthUI("Compte non autorisé", "error");
        showToast("Cet e-mail n'est pas autorisé dans les règles Firestore.");
        applyFilters();
      } else {
        updateAuthUI("Erreur de synchro", "error");
        showToast("Erreur de connexion à la base Firestore.");
      }
    }
  );
}

async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
    showToast("Connexion réussie ✓");
  } catch (err) {
    if (err.code === "auth/popup-closed-by-user") return;
    if (err.code === "auth/unauthorized-domain") {
      showToast("Ajoutez ce domaine dans Firebase Auth → Domaines autorisés.");
    } else if (err.code === "auth/popup-blocked") {
      showToast("Autorisez la fenêtre pop-up Google dans votre navigateur.");
    } else {
      showToast("Échec de la connexion Google.");
      console.error(err);
    }
  }
}

async function signOutGoogle() {
  flushPendingNote();
  stopVisitsSubscription();
  await signOut(auth);
  state.user = null;
  state.accessDenied = false;
  state.visits = {};
  updateAuthUI();
  applyFilters();
  if (!document.getElementById("detailSheet").classList.contains("hidden")) {
    renderSelectedDomaine();
  }
  showToast("Déconnecté");
}

function initAuth() {
  onAuthStateChanged(auth, (user) => {
    state.user = user || null;
    state.accessDenied = false;
    if (user) {
      subscribeVisits();
    } else {
      stopVisitsSubscription();
      state.visits = {};
      updateAuthUI();
      applyFilters();
    }
    if (!document.getElementById("detailSheet").classList.contains("hidden")) {
      renderSelectedDomaine();
    }
  });
}

async function persistVisit(d, visitObj) {
  if (!state.user || state.accessDenied) return;
  try {
    await setDoc(doc(db, "visites", d._id), {
      date: visitObj.date,
      note: visitObj.note || "",
      nom: d.n || "",
      commune: d.c || "",
      siren: d.s || "",
      updatedBy: state.user.email || "",
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    console.error(err);
    showToast(
      err.code === "permission-denied"
        ? "Écriture refusée (vérifiez les règles Firestore)."
        : "Erreur lors de l'enregistrement."
    );
  }
}

async function removeVisit(d) {
  if (!state.user || state.accessDenied) return;
  try {
    await deleteDoc(doc(db, "visites", d._id));
  } catch (err) {
    console.error(err);
    showToast("Erreur lors de la suppression.");
  }
}

function flushPendingNote() {
  if (noteSaveTimer) {
    clearTimeout(noteSaveTimer);
    noteSaveTimer = null;
  }
  if (pendingNoteDomaine) {
    const d = pendingNoteDomaine;
    pendingNoteDomaine = null;
    if (state.visits[d._id]) {
      persistVisit(d, state.visits[d._id]);
    }
  }
}

/* ---------- Utilitaires ---------- */

function formatDateFr(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function normText(s) {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInt(n) {
  return Math.round(n).toLocaleString("fr-FR");
}

function formatEur(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(".", ",") + " M€";
  return formatInt(n) + " €";
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function createCircleGeoJSON(lon, lat, radiusKm, steps = 64) {
  const coords = [];
  const latRad = (lat * Math.PI) / 180;
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos(latRad));

  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    coords.push([lon + dLon * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [coords] }, properties: {} }]
  };
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
}

/* ---------- Initialisation Carte MapLibre ---------- */

function initMap() {
  const IGN_PLAN =
    "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";
  const IGN_ORTHO =
    "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";

  map = new maplibregl.Map({
    container: "map",
    center: [3.48, 43.58],
    zoom: 9.4,
    minZoom: 7,
    maxZoom: 19,
    attributionControl: false,
    style: {
      version: 8,
      glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
      sources: {
        "ign-plan": { type: "raster", tiles: [IGN_PLAN], tileSize: 256, maxzoom: 19, attribution: "© IGN Géoplateforme" },
        "ign-ortho": { type: "raster", tiles: [IGN_ORTHO], tileSize: 256, maxzoom: 19, attribution: "© IGN Géoplateforme" }
      },
      layers: [
        {
          id: "basemap-epure",
          type: "raster",
          source: "ign-plan",
          layout: { visibility: "visible" },
          paint: { "raster-saturation": -0.82, "raster-brightness-min": 0.12, "raster-contrast": -0.06 }
        },
        {
          id: "basemap-plan",
          type: "raster",
          source: "ign-plan",
          layout: { visibility: "none" }
        },
        {
          id: "basemap-sat",
          type: "raster",
          source: "ign-ortho",
          layout: { visibility: "none" }
        }
      ]
    }
  });

  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

  map.on("load", async () => {
    addMapLayers();
    await loadData();
  });
}

function addMapLayers() {
  const emptyFC = { type: "FeatureCollection", features: [] };

  map.addSource("radius-circle", { type: "geojson", data: emptyFC });
  map.addLayer({
    id: "radius-fill",
    type: "fill",
    source: "radius-circle",
    paint: { "fill-color": "#6B1D2F", "fill-opacity": 0.08 }
  });
  map.addLayer({
    id: "radius-line",
    type: "line",
    source: "radius-circle",
    paint: { "line-color": "#6B1D2F", "line-width": 2, "line-dasharray": [3, 2], "line-opacity": 0.65 }
  });

  map.addSource("domaines", {
    type: "geojson",
    data: emptyFC,
    cluster: true,
    clusterMaxZoom: 13,
    clusterRadius: 46
  });

  map.addLayer({
    id: "clusters",
    type: "circle",
    source: "domaines",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": [
        "step", ["get", "point_count"],
        "#8E2942", 30,
        "#6B1D2F", 200,
        "#4A101E"
      ],
      "circle-radius": [
        "step", ["get", "point_count"],
        17, 30,
        22, 200,
        27
      ],
      "circle-stroke-width": 2.5,
      "circle-stroke-color": "rgba(255,255,255,0.9)"
    }
  });

  map.addLayer({
    id: "cluster-count",
    type: "symbol",
    source: "domaines",
    filter: ["has", "point_count"],
    layout: {
      "text-field": "{point_count_abbreviated}",
      "text-font": ["Noto Sans Bold"],
      "text-size": 12
    },
    paint: { "text-color": "#FFFFFF" }
  });

  map.addLayer({
    id: "unclustered-point",
    type: "circle",
    source: "domaines",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": [
        "case",
        ["==", ["get", "v"], 1], "#64748B",
        [">=", ["get", "pm"], 10000], "#15803D",
        ["==", ["get", "p"], 1], "#D97706",
        "#7C1D35"
      ],
      "circle-opacity": [
        "case",
        ["==", ["get", "v"], 1], 0.72,
        0.95
      ],
      "circle-radius": [
        "interpolate", ["linear"], ["zoom"],
        10, ["case", ["==", ["get", "v"], 1], 4.5, 5.8],
        15, ["case", ["==", ["get", "v"], 1], 6.5, 8.2]
      ],
      "circle-stroke-width": 1.8,
      "circle-stroke-color": "#FFFFFF"
    }
  });

  map.addSource("selected-point", { type: "geojson", data: emptyFC });
  map.addLayer({
    id: "selected-ring",
    type: "circle",
    source: "selected-point",
    paint: {
      "circle-radius": 13,
      "circle-color": "rgba(107, 29, 47, 0.22)",
      "circle-stroke-width": 2.5,
      "circle-stroke-color": "#6B1D2F"
    }
  });

  map.addSource("user-location", { type: "geojson", data: emptyFC });
  map.addLayer({
    id: "user-halo",
    type: "circle",
    source: "user-location",
    paint: { "circle-radius": 18, "circle-color": "#2563EB", "circle-opacity": 0.18 }
  });
  map.addLayer({
    id: "user-dot",
    type: "circle",
    source: "user-location",
    paint: {
      "circle-radius": 7,
      "circle-color": "#2563EB",
      "circle-stroke-width": 2.5,
      "circle-stroke-color": "#FFFFFF"
    }
  });

  map.on("click", "clusters", (e) => {
    const feature = map.queryRenderedFeatures(e.point, { layers: ["clusters"] })[0];
    if (!feature) return;
    map.getSource("domaines").getClusterExpansionZoom(feature.properties.cluster_id, (err, zoom) => {
      if (err) return;
      map.easeTo({ center: feature.geometry.coordinates, zoom: zoom + 0.5 });
    });
  });

  map.on("click", "unclustered-point", (e) => {
    const features = map.queryRenderedFeatures(e.point, { layers: ["unclustered-point"] });
    if (!features.length) return;
    const ids = new Set(features.map((f) => f.properties.idx));
    const items = state.filteredData.filter((_, i) => ids.has(i));
    openDetailSheet(items.length ? items : [state.filteredData[features[0].properties.idx]]);
  });

  map.on("mouseenter", "clusters", () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", "clusters", () => (map.getCanvas().style.cursor = ""));
  map.on("mouseenter", "unclustered-point", () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", "unclustered-point", () => (map.getCanvas().style.cursor = ""));
}

/* ---------- Chargement & Indexation ---------- */

async function loadData() {
  try {
    const res = await fetch("data/domaines.json");
    if (!res.ok) throw new Error("Fichier data/domaines.json introuvable");
    const raw = await res.json();

    state.allData = raw.map((d) => ({
      ...d,
      _id: getDomaineId(d),
      pm: d.pm || 0,
      _search: normText(`${d.n} ${d.e || ""} ${d.c} ${d.cp} ${d.s}`)
    }));

    for (const d of state.allData) {
      if (!d.c) continue;
      const key = d.c;
      let entry = state.communeIndex.get(key);
      if (!entry) {
        entry = {
          name: key,
          norm: normText(key),
          count: 0,
          minLat: d.lat, maxLat: d.lat,
          minLon: d.lon, maxLon: d.lon
        };
        state.communeIndex.set(key, entry);
      }
      entry.count++;
      if (d.lat < entry.minLat) entry.minLat = d.lat;
      if (d.lat > entry.maxLat) entry.maxLat = d.lat;
      if (d.lon < entry.minLon) entry.minLon = d.lon;
      if (d.lon > entry.maxLon) entry.maxLon = d.lon;
    }

    applyFilters();
  } catch (err) {
    document.getElementById("kpiCount").textContent = "Erreur de chargement";
    showToast("Impossible de charger data/domaines.json");
    console.error(err);
  }
}

/* ---------- Filtrage & Mise à jour Carte ---------- */

function applyFilters() {
  const { allData, selectedNafs, pacMode, visitFilter, radiusKm, siegeOnly, selectedCommune, userPos, visits } = state;

  const filtered = [];
  let pacCount = 0;
  let pacTotal = 0;
  let visitedInView = 0;
  const seenSirenPac = new Set();

  for (const d of allData) {
    if (siegeOnly && d.sg !== 1) continue;
    if (!selectedNafs.has(d.naf)) continue;
    if (selectedCommune && d.c !== selectedCommune) continue;

    const isVisited = Boolean(visits[d._id]);
    if (visitFilter === "visited" && !isVisited) continue;
    if (visitFilter === "unvisited" && isVisited) continue;

    if (pacMode === "yes" && d.p !== 1) continue;
    if (pacMode === "no" && d.p !== 0) continue;
    if (pacMode === "10k" && d.pm < 10000) continue;
    if (pacMode === "50k" && d.pm < 50000) continue;

    if (radiusKm > 0 && userPos) {
      if (haversineKm(userPos.lat, userPos.lon, d.lat, d.lon) > radiusKm) continue;
    }

    filtered.push(d);
    if (isVisited) visitedInView++;
    if (d.p === 1) {
      pacCount++;
      if (!seenSirenPac.has(d.s)) {
        seenSirenPac.add(d.s);
        pacTotal += d.pm;
      }
    }
  }

  state.filteredData = filtered;

  const geojson = {
    type: "FeatureCollection",
    features: filtered.map((d, idx) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [d.lon, d.lat] },
      properties: { idx, p: d.p, pm: d.pm, v: visits[d._id] ? 1 : 0 }
    }))
  };

  if (map && map.getSource("domaines")) {
    map.getSource("domaines").setData(geojson);
  }

  if (map && map.getSource("radius-circle")) {
    if (radiusKm > 0 && userPos) {
      map.getSource("radius-circle").setData(createCircleGeoJSON(userPos.lon, userPos.lat, radiusKm));
    } else {
      map.getSource("radius-circle").setData({ type: "FeatureCollection", features: [] });
    }
  }

  document.getElementById("kpiCount").textContent = `${formatInt(filtered.length)} domaines`;
  const pct = filtered.length ? Math.round((pacCount / filtered.length) * 100) : 0;
  document.getElementById("kpiPac").textContent =
    pacTotal > 0 ? `${pct}% PAC · ${formatEur(pacTotal)}` : `${pct}% PAC`;

  const totalVisited = Object.keys(visits).length;
  const shownVisited = visitFilter === "unvisited" ? totalVisited : visitedInView;
  document.getElementById("kpiVisited").textContent = state.user
    ? `${formatInt(shownVisited)} visitée${shownVisited > 1 ? "s" : ""}`
    : "Connectez-vous";

  updateFilterIndicators();
}

function updateFilterIndicators() {
  let activeCount = 0;
  if (state.visitFilter !== "all") activeCount++;
  if (state.selectedNafs.size < 3) activeCount++;
  if (state.pacMode !== "all") activeCount++;
  if (state.radiusKm > 0) activeCount++;
  if (!state.siegeOnly) activeCount++;

  const badge = document.getElementById("filterBadge");
  badge.textContent = activeCount;
  badge.classList.toggle("hidden", activeCount === 0);

  const chipsEl = document.getElementById("activeChips");
  chipsEl.innerHTML = "";
  if (state.selectedCommune) {
    const btn = document.createElement("button");
    btn.className = "commune-chip";
    btn.innerHTML = `${escapeHtml(state.selectedCommune)} &times;`;
    btn.onclick = () => {
      state.selectedCommune = null;
      document.getElementById("searchInput").value = "";
      document.getElementById("clearSearchBtn").classList.add("hidden");
      applyFilters();
    };
    chipsEl.appendChild(btn);
  }
}

/* ---------- Fiche Domaine & Navigation GPS ---------- */

function openDetailSheet(items) {
  flushPendingNote();
  state.selectedStack = items;
  state.stackIdx = 0;
  renderSelectedDomaine();
}

function renderSelectedDomaine() {
  const d = state.selectedStack[state.stackIdx];
  if (!d) return;

  const sheet = document.getElementById("detailSheet");
  sheet.classList.remove("hidden");

  if (map && map.getSource("selected-point")) {
    map.getSource("selected-point").setData({
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: { type: "Point", coordinates: [d.lon, d.lat] }, properties: {} }]
    });
  }

  const multiBar = document.getElementById("multiAddressBar");
  if (state.selectedStack.length > 1) {
    multiBar.classList.remove("hidden");
    document.getElementById("multiCounter").textContent =
      `${state.stackIdx + 1} / ${state.selectedStack.length} établissements à cette adresse`;
  } else {
    multiBar.classList.add("hidden");
  }

  document.getElementById("sheetName").textContent = d.n;
  const subEl = document.getElementById("sheetEnseigne");
  if (d.e) {
    subEl.textContent = `Enseigne : ${d.e}`;
    subEl.classList.remove("hidden");
  } else {
    subEl.classList.add("hidden");
  }

  const visitInfo = state.visits[d._id];
  const toggleBtn = document.getElementById("visitToggleBtn");
  const noteWrap = document.getElementById("visitNoteWrap");
  const noteInput = document.getElementById("visitNoteInput");

  if (!state.user) {
    toggleBtn.classList.remove("visited");
    toggleBtn.textContent = "Se connecter avec Google pour suivre les visites";
    noteWrap.classList.add("hidden");
    noteInput.value = "";
  } else if (state.accessDenied) {
    toggleBtn.classList.remove("visited");
    toggleBtn.textContent = "Compte non autorisé à modifier les visites";
    noteWrap.classList.add("hidden");
    noteInput.value = "";
  } else if (visitInfo) {
    toggleBtn.classList.add("visited");
    toggleBtn.textContent = `✓ Visitée le ${formatDateFr(visitInfo.date)} (cliquer pour annuler)`;
    noteWrap.classList.remove("hidden");
    noteInput.value = visitInfo.note || "";
  } else {
    toggleBtn.classList.remove("visited");
    toggleBtn.textContent = "Marquer comme visitée";
    noteWrap.classList.add("hidden");
    noteInput.value = "";
  }

  const badges = [];
  badges.push(`<span class="pill pill-naf">${escapeHtml(d.naf)} · ${escapeHtml(NAF_LABELS[d.naf] || "")}</span>`);
  if (d.p === 1) {
    badges.push(`<span class="pill pill-pac">PAC : ${formatInt(d.pm)} €</span>`);
  } else {
    badges.push(`<span class="pill pill-nopac">Non bénéficiaire PAC</span>`);
  }
  if (state.userPos) {
    const dist = haversineKm(state.userPos.lat, state.userPos.lon, d.lat, d.lon);
    const label = dist < 1 ? `${Math.round(dist * 1000)} m` : `${dist.toFixed(1).replace(".", ",")} km`;
    badges.push(`<span class="pill pill-dist">à ${label}</span>`);
  }
  document.getElementById("sheetBadges").innerHTML = badges.join("");

  const eff = d.ef ? EFFECTIFS_LABELS[d.ef] || `Code ${d.ef}` : "Non renseigné";
  let pacHtml = "";
  if (d.p === 1) {
    const parts = [];
    if (d.fg) parts.push(`FEAGA : <b>${formatInt(d.fg)} €</b>`);
    if (d.fd) parts.push(`FEADER : <b>${formatInt(d.fd)} €</b>`);
    pacHtml = `
      <div class="pac-detail-box">
        ${parts.length ? `<div>${parts.join(" · ")}</div>` : ""}
        ${d.pd ? `<div style="margin-top:4px; opacity:0.9;">${escapeHtml(d.pd)}</div>` : ""}
      </div>
    `;
  }

  document.getElementById("sheetBody").innerHTML = `
    <div class="info-row">
      <span class="info-label">Adresse</span>
      <span class="info-value">${escapeHtml(d.ad || d.c || "Non renseignée")}</span>
    </div>
    <div class="info-grid-2">
      <div class="info-row">
        <span class="info-label">Effectifs</span>
        <span class="info-value">${escapeHtml(eff)}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Création</span>
        <span class="info-value">${escapeHtml(d.dc || "Non renseignée")}</span>
      </div>
    </div>
    <div class="info-grid-2">
      <div class="info-row">
        <span class="info-label">SIREN</span>
        <span class="info-value">${escapeHtml(d.s)}</span>
      </div>
      <div class="info-row">
        <span class="info-label">SIRET</span>
        <span class="info-value">${escapeHtml(d.st)}</span>
      </div>
    </div>
    ${pacHtml}
  `;

  document.getElementById("btnGmaps").href =
    `https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lon}`;
  document.getElementById("btnWaze").href =
    `https://waze.com/ul?ll=${d.lat},${d.lon}&navigate=yes`;
  document.getElementById("btnApple").href =
    `https://maps.apple.com/?daddr=${d.lat},${d.lon}`;
}

function closeDetailSheet() {
  flushPendingNote();
  document.getElementById("detailSheet").classList.add("hidden");
  if (map && map.getSource("selected-point")) {
    map.getSource("selected-point").setData({ type: "FeatureCollection", features: [] });
  }
}

/* ---------- Export CSV & Sauvegarde / Import JSON ---------- */

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportVisitsCsv() {
  const ids = Object.keys(state.visits);
  if (!ids.length) {
    showToast("Aucune exploitation visitée à exporter.");
    return;
  }

  const byId = new Map(state.allData.map((d) => [d._id, d]));
  const lines = ["Date_Visite;SIREN;SIRET;Nom;Commune;Code_NAF;Beneficiaire_PAC;Montant_PAC_EUR;Note;Par"];

  for (const id of ids) {
    const v = state.visits[id];
    const d = byId.get(id);
    if (!d) continue;
    const row = [
      v.date || "",
      d.s,
      d.st,
      `"${(d.n || "").replace(/"/g, '""')}"`,
      `"${(d.c || "").replace(/"/g, '""')}"`,
      d.naf,
      d.p === 1 ? "Oui" : "Non",
      d.pm || 0,
      `"${(v.note || "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`,
      v.updatedBy || ""
    ];
    lines.push(row.join(";"));
  }

  const csvContent = "\uFEFF" + lines.join("\n");
  const today = new Date().toISOString().slice(0, 10);
  downloadBlob(new Blob([csvContent], { type: "text/csv;charset=utf-8;" }), `prospection_viti34_${today}.csv`);
  showToast(`${lines.length - 1} visite(s) exportée(s) en CSV`);
}

function exportVisitsJson() {
  const count = Object.keys(state.visits).length;
  if (!count) {
    showToast("Aucune visite à sauvegarder.");
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  downloadBlob(
    new Blob([JSON.stringify(state.visits, null, 2)], { type: "application/json" }),
    `sauvegarde_visites_viti34_${today}.json`
  );
  showToast("Fichier de sauvegarde téléchargé");
}

function importVisitsJson(file) {
  if (!state.user || state.accessDenied) {
    showToast("Connectez-vous avec Google pour importer des visites.");
    return;
  }
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (typeof parsed !== "object" || parsed === null) throw new Error();
      const byId = new Map(state.allData.map((d) => [d._id, d]));
      const entries = Object.entries(parsed);
      let imported = 0;

      for (const [id, v] of entries) {
        if (!v || typeof v !== "object") continue;
        const d = byId.get(id) || { _id: id, n: "", c: "", s: "" };
        await persistVisit(d, {
          date: v.date || new Date().toISOString().slice(0, 10),
          note: v.note || ""
        });
        imported++;
      }
      showToast(`${imported} visite(s) importée(s) vers le cloud ✓`);
    } catch {
      showToast("Fichier JSON invalide.");
    }
  };
  reader.readAsText(file);
}

/* ---------- Géolocalisation GPS ---------- */

function activateGps(onAcquired) {
  if (!navigator.geolocation) {
    showToast("La géolocalisation n'est pas supportée par ce navigateur.");
    return;
  }

  const btn = document.getElementById("gpsBtn");

  if (state.userPos && !onAcquired) {
    map.easeTo({ center: [state.userPos.lon, state.userPos.lat], zoom: Math.max(map.getZoom(), 12.5) });
    return;
  }

  btn.classList.add("loading");
  let firstFix = true;

  if (state.watchId !== null) {
    if (state.userPos && onAcquired) onAcquired(state.userPos);
    btn.classList.remove("loading");
    return;
  }

  state.watchId = navigator.geolocation.watchPosition(
    (pos) => {
      state.userPos = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: pos.coords.accuracy
      };

      btn.classList.remove("loading");
      btn.classList.add("tracking");

      if (map && map.getSource("user-location")) {
        map.getSource("user-location").setData({
          type: "FeatureCollection",
          features: [{ type: "Feature", geometry: { type: "Point", coordinates: [state.userPos.lon, state.userPos.lat] }, properties: {} }]
        });
      }

      if (firstFix) {
        firstFix = false;
        if (onAcquired) {
          onAcquired(state.userPos);
        } else {
          map.easeTo({ center: [state.userPos.lon, state.userPos.lat], zoom: 12.5 });
          showToast("Position GPS activée");
        }
      }

      if (state.radiusKm > 0) applyFilters();
      if (!document.getElementById("detailSheet").classList.contains("hidden")) {
        renderSelectedDomaine();
      }
    },
    (err) => {
      btn.classList.remove("loading", "tracking");
      state.watchId = null;
      const msg =
        err.code === 1
          ? "Autorisez l'accès au GPS dans votre navigateur."
          : "Impossible d'obtenir votre position GPS.";
      showToast(msg);
      if (state.radiusKm > 0) {
        state.radiusKm = 0;
        document.querySelectorAll("#radiusFilters .seg-btn").forEach((b) =>
          b.classList.toggle("active", b.dataset.radius === "0")
        );
      }
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
  );
}

function fitToRadius(pos, km) {
  const latRad = (pos.lat * Math.PI) / 180;
  const dLat = (km / 111.32) * 1.15;
  const dLon = (km / (111.32 * Math.cos(latRad))) * 1.15;
  map.fitBounds(
    [
      [pos.lon - dLon, pos.lat - dLat],
      [pos.lon + dLon, pos.lat + dLat]
    ],
    { padding: 50, duration: 700 }
  );
}

/* ---------- Recherche Communes & Domaines ---------- */

function handleSearch(query) {
  const resultsEl = document.getElementById("searchResults");
  const clearBtn = document.getElementById("clearSearchBtn");
  const q = normText(query.trim());

  clearBtn.classList.toggle("hidden", !q);
  if (q.length < 2) {
    resultsEl.classList.add("hidden");
    return;
  }

  const communes = [];
  for (const c of state.communeIndex.values()) {
    if (c.norm.includes(q)) communes.push(c);
  }
  communes.sort((a, b) => {
    const aStarts = a.norm.startsWith(q) ? 0 : 1;
    const bStarts = b.norm.startsWith(q) ? 0 : 1;
    return aStarts - bStarts || b.count - a.count;
  });

  const domaines = [];
  for (const d of state.allData) {
    if (state.siegeOnly && d.sg !== 1) continue;
    if (d._search.includes(q)) {
      domaines.push(d);
      if (domaines.length >= 6) break;
    }
  }

  if (!communes.length && !domaines.length) {
    resultsEl.innerHTML = `<div class="search-section-title">Aucun résultat pour « ${escapeHtml(query)} »</div>`;
    resultsEl.classList.remove("hidden");
    return;
  }

  let html = "";
  if (communes.length) {
    html += `<div class="search-section-title">Communes (filtrer la zone)</div>`;
    html += communes
      .slice(0, 4)
      .map(
        (c) => `
      <button type="button" class="search-item" data-type="commune" data-val="${escapeHtml(c.name)}">
        <div>
          <div class="search-item-main">${escapeHtml(c.name)}</div>
          <div class="search-item-sub">Hérault (34)</div>
        </div>
        <span class="search-count">${c.count}</span>
      </button>`
      )
      .join("");
  }

  if (domaines.length) {
    html += `<div class="search-section-title">Domaines</div>`;
    html += domaines
      .map(
        (d, i) => `
      <button type="button" class="search-item" data-type="domaine" data-idx="${i}">
        <div style="min-width:0;">
          <div class="search-item-main">${escapeHtml(d.n)}</div>
          <div class="search-item-sub">${escapeHtml(d.c)} · ${escapeHtml(d.naf)}${d.p ? ` · PAC ${formatInt(d.pm)} €` : ""}</div>
        </div>
        ${state.visits[d._id] ? `<span class="search-visited-tag">✓ Visitée</span>` : ""}
      </button>`
      )
      .join("");
  }

  resultsEl.innerHTML = html;
  resultsEl.classList.remove("hidden");

  resultsEl.querySelectorAll(".search-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      resultsEl.classList.add("hidden");
      if (btn.dataset.type === "commune") {
        const cname = btn.dataset.val;
        const c = state.communeIndex.get(cname);
        state.selectedCommune = cname;
        document.getElementById("searchInput").value = cname;
        applyFilters();
        if (c) {
          map.fitBounds(
            [
              [c.minLon - 0.01, c.minLat - 0.01],
              [c.maxLon + 0.01, c.maxLat + 0.01]
            ],
            { padding: 60, maxZoom: 14 }
          );
        }
      } else {
        const d = domaines[Number(btn.dataset.idx)];
        document.getElementById("searchInput").value = d.n;
        map.flyTo({ center: [d.lon, d.lat], zoom: 15.5 });
        openDetailSheet([d]);
      }
    });
  });
}

/* ---------- Événements UI ---------- */

function bindUI() {
  document.getElementById("googleLoginBtn").addEventListener("click", signInWithGoogle);
  document.getElementById("googleLogoutBtn").addEventListener("click", signOutGoogle);

  const searchInput = document.getElementById("searchInput");
  searchInput.addEventListener("input", (e) => handleSearch(e.target.value));
  document.getElementById("clearSearchBtn").addEventListener("click", () => {
    searchInput.value = "";
    document.getElementById("searchResults").classList.add("hidden");
    document.getElementById("clearSearchBtn").classList.add("hidden");
    if (state.selectedCommune) {
      state.selectedCommune = null;
      applyFilters();
    }
  });

  const toggleBtn = document.getElementById("toggleFiltersBtn");
  const drawer = document.getElementById("filtersDrawer");
  toggleBtn.addEventListener("click", () => {
    const isOpen = !drawer.classList.contains("hidden");
    drawer.classList.toggle("hidden", isOpen);
    toggleBtn.classList.toggle("active", !isOpen);
    toggleBtn.setAttribute("aria-expanded", String(!isOpen));
  });

  document.querySelectorAll("#visitFilters .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.visitFilter = btn.dataset.visit;
      document.querySelectorAll("#visitFilters .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      applyFilters();
    });
  });

  document.querySelectorAll("#nafFilters .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const code = chip.dataset.naf;
      if (state.selectedNafs.has(code)) {
        if (state.selectedNafs.size === 1) {
          showToast("Au moins un code NAF doit rester sélectionné.");
          return;
        }
        state.selectedNafs.delete(code);
        chip.classList.remove("active");
      } else {
        state.selectedNafs.add(code);
        chip.classList.add("active");
      }
      applyFilters();
    });
  });

  document.querySelectorAll("#pacFilters .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pacMode = btn.dataset.pac;
      document.querySelectorAll("#pacFilters .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      applyFilters();
    });
  });

  document.querySelectorAll("#radiusFilters .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const km = Number(btn.dataset.radius);
      state.radiusKm = km;
      document.querySelectorAll("#radiusFilters .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      if (km > 0) {
        if (state.userPos) {
          applyFilters();
          fitToRadius(state.userPos, km);
        } else {
          showToast("Recherche de votre position GPS…");
          activateGps((pos) => {
            applyFilters();
            fitToRadius(pos, km);
          });
        }
      } else {
        applyFilters();
      }
    });
  });

  document.getElementById("siegeOnlyToggle").addEventListener("change", (e) => {
    state.siegeOnly = e.target.checked;
    applyFilters();
  });

  document.getElementById("resetFiltersBtn").addEventListener("click", () => {
    state.visitFilter = "all";
    state.selectedNafs = new Set(["01.21Z", "11.02B", "11.02A"]);
    state.pacMode = "all";
    state.radiusKm = 0;
    state.siegeOnly = true;
    state.selectedCommune = null;

    document.querySelectorAll("#visitFilters .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.visit === "all"));
    document.querySelectorAll("#nafFilters .chip").forEach((c) => c.classList.add("active"));
    document.querySelectorAll("#pacFilters .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.pac === "all"));
    document.querySelectorAll("#radiusFilters .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.radius === "0"));
    document.getElementById("siegeOnlyToggle").checked = true;
    searchInput.value = "";
    document.getElementById("clearSearchBtn").classList.add("hidden");

    applyFilters();
    map.easeTo({ center: [3.48, 43.58], zoom: 9.4 });
  });

  // Bascule visité / non visité -> Firestore
  document.getElementById("visitToggleBtn").addEventListener("click", () => {
    const d = state.selectedStack[state.stackIdx];
    if (!d) return;

    if (!state.user) {
      signInWithGoogle();
      return;
    }
    if (state.accessDenied) {
      showToast("Ce compte Google n'est pas autorisé dans les règles Firestore.");
      return;
    }

    flushPendingNote();

    if (state.visits[d._id]) {
      delete state.visits[d._id];
      renderSelectedDomaine();
      applyFilters();
      removeVisit(d);
      showToast("Retirée des exploitations visitées");
    } else {
      const visitObj = {
        date: new Date().toISOString().slice(0, 10),
        note: "",
        updatedBy: state.user.email || ""
      };
      state.visits[d._id] = visitObj;
      renderSelectedDomaine();
      applyFilters();
      persistVisit(d, visitObj);
      showToast("Exploitation marquée comme visitée ✓");
    }
  });

  // Sauvegarde auto de la note (avec délai de 600 ms pour économiser les écritures)
  const noteInput = document.getElementById("visitNoteInput");
  noteInput.addEventListener("input", (e) => {
    const d = state.selectedStack[state.stackIdx];
    if (!d || !state.visits[d._id] || !state.user || state.accessDenied) return;
    state.visits[d._id].note = e.target.value;
    pendingNoteDomaine = d;
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => flushPendingNote(), 600);
  });
  noteInput.addEventListener("blur", () => flushPendingNote());

  document.getElementById("exportCsvBtn").addEventListener("click", exportVisitsCsv);
  document.getElementById("exportJsonBtn").addEventListener("click", exportVisitsJson);
  document.getElementById("importJsonInput").addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      importVisitsJson(e.target.files[0]);
      e.target.value = "";
    }
  });

  document.querySelectorAll("#basemapSwitcher .bm-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const bm = btn.dataset.bm;
      document.querySelectorAll("#basemapSwitcher .bm-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      map.setLayoutProperty("basemap-epure", "visibility", bm === "epure" ? "visible" : "none");
      map.setLayoutProperty("basemap-plan", "visibility", bm === "plan" ? "visible" : "none");
      map.setLayoutProperty("basemap-sat", "visibility", bm === "sat" ? "visible" : "none");
    });
  });

  document.getElementById("gpsBtn").addEventListener("click", () => activateGps());
  document.getElementById("closeSheetBtn").addEventListener("click", closeDetailSheet);
  document.getElementById("prevDomaineBtn").addEventListener("click", () => {
    flushPendingNote();
    state.stackIdx = (state.stackIdx - 1 + state.selectedStack.length) % state.selectedStack.length;
    renderSelectedDomaine();
  });
  document.getElementById("nextDomaineBtn").addEventListener("click", () => {
    flushPendingNote();
    state.stackIdx = (state.stackIdx + 1) % state.selectedStack.length;
    renderSelectedDomaine();
  });
}

function boot() {
  initMap();
  bindUI();
  initAuth();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}