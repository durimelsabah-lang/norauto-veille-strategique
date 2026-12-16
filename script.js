"use strict";

const CATEGORY_LABELS = {
  technologique: "Technologique",
  concurrentielle: "Concurrentielle",
  "e-reputation": "E-réputation",
  commerciale: "Commerciale"
};
const CRITERIA = [
  ["author", "Auteur"], ["date", "Date"], ["source", "Source"],
  ["proposition", "Proposition"], ["intention", "Intention"]
];
const LOCAL_SCORE_KEY = "norauto-watch-manual-scores-v1";
let articles = [];
let sourcesData = { feeds: [], sources: [] };
let categoryChart;
let reliabilityChart;

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const localScores = () => {
  try { return JSON.parse(localStorage.getItem(LOCAL_SCORE_KEY) || "{}"); }
  catch { return {}; }
};
const localReview = (article) => localScores()[article.id] || null;
const getAssessment = (article) => localReview(article)?.assessment || localReview(article) || article.assessment || {};
const isVerified = (article) => article.verificationStatus === "verified" || localReview(article)?.verificationStatus === "verified";
const isAnalyzed = (article) => ["analyzed", "verified"].includes(article.verificationStatus) || isVerified(article);
const criterionScores = (assessment) => CRITERIA.map(([key]) => assessment[key]?.score);
const isRated = (assessment) => criterionScores(assessment).every((score) => score !== null && score !== undefined && score !== "" && Number.isFinite(Number(score)) && Number(score) >= 0 && Number(score) <= 2);
const scoreOf = (article) => {
  const assessment = getAssessment(article);
  if (!isRated(assessment)) return null;
  return Math.round(criterionScores(assessment).reduce((sum, score) => sum + Number(score), 0) * 10) / 10;
};
const scoreClass = (score) => {
  if (score === null) return "score-unrated";
  if (score >= 9.5) return "score-very-high";
  if (score >= 8) return "score-high";
  if (score >= 6) return "score-medium";
  if (score >= 3) return "score-low";
  return "score-very-low";
};
const scoreDescription = (score) => ({
  "score-very-high": "Très fiable", "score-high": "Fiable",
  "score-medium": "Moyennement fiable", "score-low": "Peu fiable",
  "score-very-low": "Très peu fiable", "score-unrated": "À évaluer"
}[scoreClass(score)]);
const formatDate = (value) => {
  if (!value) return "Date non renseignée";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date non renseignée";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Europe/Paris" }).format(date);
};
const trustedArticles = () => articles.filter((article) => isAnalyzed(article) && scoreOf(article) !== null);
const sourceName = (article) => article.source || "Source non renseignée";

async function loadData() {
  const [articlesResponse, sourcesResponse] = await Promise.all([
    fetch("data/articles.json", { cache: "no-store" }),
    fetch("data/sources.json", { cache: "no-store" })
  ]);
  if (!articlesResponse.ok) throw new Error(`Chargement des articles impossible (${articlesResponse.status}).`);
  const articleData = await articlesResponse.json();
  articles = Array.isArray(articleData) ? articleData : (articleData.items || []);
  if (sourcesResponse.ok) sourcesData = await sourcesResponse.json();
  const refresh = articleData.lastSuccessfulRefresh || sourcesData.lastSuccessfulRefresh;
  $("#last-refresh").textContent = refresh
    ? `Dernière actualisation réussie · ${formatDate(refresh)}`
    : "Aucune actualisation réussie enregistrée pour le moment.";
  $("#current-year").textContent = new Date().getFullYear();
  renderAll();
}

function renderAll() {
  renderStats();
  renderCharts();
  renderInsights();
  renderArticles();
  renderSources();
}

function renderStats() {
  const evaluated = trustedArticles();
  const rated = articles.map(scoreOf).filter((score) => score !== null);
  const reliable = rated.filter((score) => score >= 8).length;
  const okFeeds = (sourcesData.feeds || []).filter((feed) => feed.status === "ok").length;
  $("#stat-total").textContent = articles.length;
  $("#stat-verified").textContent = `${evaluated.length} évaluée${evaluated.length > 1 ? "s" : ""} automatiquement`;
  $("#stat-average").innerHTML = `${rated.length ? (rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(1).replace(".", ",") : "—"}<small>/10</small>`;
  $("#stat-reliable").textContent = rated.length ? `${Math.round(reliable / rated.length * 100)} %` : "—";
  $("#stat-feeds").textContent = `${okFeeds}/${(sourcesData.feeds || []).length}`;
  $("#pending-notice").textContent = articles.some((article) => !isAnalyzed(article) || scoreOf(article) === null)
    ? "Les articles en attente sont exclus des analyses."
    : "Les scores automatiques évaluent des indices ; ils ne prouvent pas à eux seuls l’exactitude des faits.";
}

function renderCharts() {
  if (!window.Chart) {
    document.querySelectorAll(".chart-fallback").forEach((el) => { el.hidden = false; el.textContent = "Graphiques indisponibles : la bibliothèque de visualisation n’a pas pu être chargée."; });
    document.querySelectorAll("canvas").forEach((el) => { el.hidden = true; });
    return;
  }
  const colors = ["#174775", "#e7bb12", "#3a8a62", "#7c93ad"];
  const byCategory = Object.keys(CATEGORY_LABELS).map((category) => articles.filter((article) => article.category === category).length);
  const categoryConfig = {
    type: "doughnut",
    data: { labels: Object.values(CATEGORY_LABELS), datasets: [{ data: byCategory, backgroundColor: colors, borderWidth: 0, hoverOffset: 6 }] },
    options: { maintainAspectRatio: false, cutout: "67%", plugins: { legend: { position: "right", labels: { usePointStyle: true, pointStyle: "circle", boxWidth: 7, padding: 16, font: { size: 10 } } } } }
  };
  const scores = articles.map(scoreOf).filter((score) => score !== null);
  const levels = [
    scores.filter((score) => score >= 9.5).length,
    scores.filter((score) => score >= 8 && score < 9.5).length,
    scores.filter((score) => score >= 6 && score < 8).length,
    scores.filter((score) => score >= 3 && score < 6).length,
    scores.filter((score) => score < 3).length,
    articles.length - scores.length
  ];
  const scoreConfig = {
    type: "bar",
    data: { labels: ["Très fiable", "Fiable", "Moyenne", "Faible", "Très faible", "À analyser"], datasets: [{ data: levels, backgroundColor: ["#11653a", "#8dcc9e", "#f0ca55", "#e8a06a", "#df7872", "#c5ccd5"], borderRadius: 4, maxBarThickness: 31 }] },
    options: { indexAxis: "y", maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0, font: { size: 9 } }, grid: { color: "#edf0f3" } }, y: { grid: { display: false }, ticks: { font: { size: 10 } } } } }
  };
  if (categoryChart) categoryChart.destroy();
  if (reliabilityChart) reliabilityChart.destroy();
  categoryChart = new Chart($("#category-chart"), categoryConfig);
  reliabilityChart = new Chart($("#reliability-chart"), scoreConfig);
}

function renderInsights() {
  const verified = trustedArticles();
  const listFor = (field, selector, empty) => {
    const values = [...new Set(verified.flatMap((article) => Array.isArray(article[field]) ? article[field] : (article[field] ? [article[field]] : [])))].slice(0, 4);
    $(selector).innerHTML = values.length ? values.map((value) => `<li>${escapeHtml(value)}</li>`).join("") : `<li>${escapeHtml(empty)}</li>`;
  };
  listFor("opportunities", "#opportunities-list", "Aucune opportunité individualisée avec des preuves suffisantes.");
  listFor("threats", "#threats-list", "Aucune menace individualisée avec des preuves suffisantes.");
  const weekAgo = Date.now() - 7 * 86400000;
  const weekSignals = verified.filter((article) => new Date(article.publishedAt).getTime() >= weekAgo);
  $("#weekly-meta").textContent = `${weekSignals.length} signal${weekSignals.length > 1 ? "aux" : ""} analysé${weekSignals.length > 1 ? "s" : ""} automatiquement au cours des 7 derniers jours.`;
  if (!weekSignals.length) {
    $("#weekly-summary").textContent = "Aucun signal analysé cette semaine. Les articles en attente ne sont pas interprétés.";
    return;
  }
  const categorySummary = Object.entries(CATEGORY_LABELS)
    .map(([category, label]) => {
      const count = weekSignals.filter((article) => article.category === category).length;
      return count ? `${count} ${label.toLocaleLowerCase("fr")}` : null;
    }).filter(Boolean).join(", ");
  const leadSignals = weekSignals.slice(0, 3)
    .map((article) => `${article.title} — ${sourceName(article)} (${formatDate(article.publishedAt)})`)
    .join(" · ");
  $("#weekly-summary").textContent = `${weekSignals.length} signal${weekSignals.length > 1 ? "aux" : ""} analysé${weekSignals.length > 1 ? "s" : ""}${categorySummary ? ` réparti${weekSignals.length > 1 ? "s" : ""} entre ${categorySummary}` : ""}. À retenir : ${leadSignals}`;
}

function filteredArticles() {
  const query = $("#search-input").value.trim().toLocaleLowerCase("fr");
  const category = $("#category-filter").value;
  const period = Number($("#period-filter").value);
  const reliability = $("#reliability-filter").value;
  const competitor = $("#competitor-filter").value;
  const cutoff = period ? Date.now() - period * 86400000 : null;
  return articles.filter((article) => {
    const score = scoreOf(article);
    const analyzed = isAnalyzed(article) && score !== null;
    const searchable = [article.title, article.summary, article.source, article.author, article.competitor, ...(article.competitors || [])].join(" ").toLocaleLowerCase("fr");
    if (query && !searchable.includes(query)) return false;
    if (category && article.category !== category) return false;
    if (cutoff && (!article.publishedAt || new Date(article.publishedAt).getTime() < cutoff)) return false;
    if (competitor && !(article.competitor === competitor || (article.competitors || []).includes(competitor) || searchable.includes(competitor.toLocaleLowerCase("fr")))) return false;
    if (["analyzed", "verified"].includes(reliability) && !analyzed) return false;
    if (reliability === "pending" && analyzed) return false;
    if (reliability === "reliable" && (score === null || score < 8)) return false;
    if (reliability === "medium" && (score === null || score < 6 || score >= 8)) return false;
    if (reliability === "low" && (score === null || score >= 6)) return false;
    return true;
  }).sort((a, b) => {
    if ($("#sort-filter").value === "score") return (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1) || new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0);
    return new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0);
  });
}

function criteriaHtml(article) {
  const assessment = getAssessment(article);
  return `<details class="criteria-details"><summary>Voir le détail des cinq critères</summary><ul class="criteria-list">${CRITERIA.map(([key, label]) => {
    const item = assessment[key] || {};
    const score = item.score !== null && item.score !== undefined && item.score !== "" && Number.isFinite(Number(item.score)) ? `${Number(item.score).toLocaleString("fr-FR")}/2` : "Non évalué";
    return `<li><strong>${label} · ${score}</strong><br>${escapeHtml(item.reason || "Justification non renseignée.")}${item.evidence ? `<br><span class="criterion-evidence">Indice : ${escapeHtml(item.evidence)}</span>` : ""}</li>`;
  }).join("")}</ul></details>`;
}

function reviewForm(article) {
  const assessment = getAssessment(article);
  const fields = CRITERIA.map(([key, label]) => {
    const value = assessment[key] || {};
    return `<label>${label}<select name="${key}-score" required><option value="">Note…</option>${[0, .5, 1, 1.5, 2].map((score) => `<option value="${score}" ${value.score !== null && value.score !== undefined && Number(value.score) === score ? "selected" : ""}>${score.toLocaleString("fr-FR")} / 2</option>`).join("")}</select><input name="${key}-reason" required minlength="8" value="${escapeHtml(value.reason || "")}" placeholder="Justifier la note"></label>`;
  }).join("");
  return `<details class="manual-review"><summary>Correction locale facultative du score automatique</summary><form class="review-form" data-id="${escapeHtml(article.id)}"><div class="review-fields">${fields}</div><div class="review-actions"><button type="submit">Enregistrer la correction locale</button><small>Optionnelle, conservée uniquement dans ce navigateur.</small></div></form></details>`;
}

function articleCard(article) {
  const score = scoreOf(article);
  const className = scoreClass(score);
  const analyzed = isAnalyzed(article) && score !== null;
  const statusLabel = article.verificationStatus === "verified" || localReview(article)?.verificationStatus === "verified"
    ? "Vérifiée manuellement"
    : analyzed ? "Analysée automatiquement" : "En attente d’analyse";
  const safeUrl = (() => { try { const url = new URL(article.url); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } })();
  const title = safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(article.title || "Titre non renseigné")} ↗</a>` : escapeHtml(article.title || "Titre non renseigné");
  const archiveLabel = article.archived ? '<span class="status-tag">Archive</span>' : "";
  const impact = article.potentialImpact || article.consequences;
  return `<article class="article-card">
    <div class="article-topline"><span class="category-tag">${escapeHtml(CATEGORY_LABELS[article.category] || "Catégorie à confirmer")}</span><span class="status-tag ${analyzed ? "verified" : ""}">${escapeHtml(statusLabel)}</span>${archiveLabel}<span class="article-date">Publié le ${escapeHtml(formatDate(article.publishedAt))}</span></div>
    <h3>${title}</h3>
    <p class="article-summary">${escapeHtml(article.summary || "Aucun résumé disponible dans la source.")}</p>
    <div class="article-meta"><span><strong>Source :</strong> ${escapeHtml(sourceName(article))}</span><span><strong>Auteur :</strong> ${escapeHtml(article.author || "Non identifié")}${article.authorExpertise ? ` · ${escapeHtml(article.authorExpertise)}` : " · expertise non établie"}</span><span><strong>Consulté le :</strong> ${escapeHtml(formatDate(article.consultedAt))}</span><span><strong>Texte source :</strong> ${{ full: "accessible", limited: "partiel", inaccessible: "inaccessible" }[article.contentAccess] || "non récupéré"}</span><span><strong>Analyse :</strong> ${escapeHtml(article.analysisMethod || "en attente")}</span></div>
    ${impact ? `<div class="article-impact"><strong>Conséquence potentielle :</strong> ${escapeHtml(impact)}</div>` : ""}
    ${article.opportunities?.length || article.threats?.length ? `<div class="article-impact">${article.opportunities?.length ? `<div><strong>Opportunité :</strong> ${escapeHtml(article.opportunities.join("; "))}</div>` : ""}${article.threats?.length ? `<div><strong>Menace :</strong> ${escapeHtml(article.threats.join("; "))}</div>` : ""}${article.strategicEvidence ? `<div class="criterion-evidence">Indice : ${escapeHtml(article.strategicEvidence)}</div>` : ""}</div>` : `<p class="analysis-note">Opportunités et menaces : aucune piste individualisée sans indice suffisant dans le contenu accessible.</p>`}
    ${article.analysisNotes ? `<p class="analysis-note">${escapeHtml(article.analysisNotes)}</p>` : ""}
    <div class="reliability"><div class="reliability-head"><strong>${score === null ? "Score non évalué" : `Fiabilité · ${score.toLocaleString("fr-FR")} / 10 · ${Math.round(score * 10)} %`}</strong><span class="score-label ${className}">${scoreDescription(score)}</span></div><div class="score-bar" role="img" aria-label="${score === null ? "Score à évaluer" : `${Math.round(score * 10)} pour cent`}"><div class="score-fill ${className}" style="width:${score === null ? 0 : score * 10}%"></div></div>${criteriaHtml(article)}</div>
    ${reviewForm(article)}
  </article>`;
}

function renderArticles() {
  const result = filteredArticles();
  $("#results-count").textContent = `${result.length} information${result.length > 1 ? "s" : ""} affichée${result.length > 1 ? "s" : ""} sur ${articles.length}`;
  $("#article-list").innerHTML = result.map(articleCard).join("");
  $("#empty-state").hidden = result.length > 0;
  document.querySelectorAll(".review-form").forEach((form) => form.addEventListener("submit", saveReview));
}

function saveReview(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const assessment = {};
  for (const [key] of CRITERIA) {
    const score = data.get(`${key}-score`);
    const reason = String(data.get(`${key}-reason`) || "").trim();
    if (score === "" || reason.length < 8) {
      form.reportValidity();
      return;
    }
    assessment[key] = { score: Number(score), reason };
  }
  const scores = localScores();
  scores[form.dataset.id] = { assessment, verificationStatus: "verified" };
  try { localStorage.setItem(LOCAL_SCORE_KEY, JSON.stringify(scores)); }
  catch { window.alert("Impossible d’enregistrer cette évaluation dans le stockage local du navigateur."); return; }
  renderAll();
}

function renderSources() {
  const feeds = sourcesData.feeds || [];
  const ok = feeds.filter((feed) => feed.status === "ok").length;
  $("#source-status-summary").textContent = `${ok} flux accessible${ok > 1 ? "s" : ""} sur ${feeds.length} lors du dernier essai.`;
  $("#feed-status-list").innerHTML = feeds.length ? feeds.map((feed) => {
    const status = feed.status === "ok" ? "ok" : (feed.status === "error" ? "error" : "");
    const detail = feed.lastChecked ? `Vérifié le ${formatDate(feed.lastChecked)} · ${feed.status === "ok" ? `${feed.itemsFetched || 0} éléments lus` : "indisponible, données existantes conservées"}` : "Pas encore vérifié par l’automatisation.";
    const link = feed.url ? `<a href="${escapeHtml(feed.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(feed.name)}</a>` : escapeHtml(feed.name);
    return `<div class="feed-status"><span class="feed-status-dot ${status}"></span><div><strong>${link}</strong><small>${escapeHtml(detail)}</small></div></div>`;
  }).join("") : '<p class="section-note">Le statut sera renseigné après la première collecte automatique.</p>';
  $("#source-directory").innerHTML = (sourcesData.sources || []).map((source) => `<a class="source-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(source.name)}</span><span class="source-type">${escapeHtml(source.type || "Référence")} ↗</span></a>`).join("");
}

function exportCsv() {
  const rows = filteredArticles();
  const columns = [
    ["Titre", "title"], ["Résumé", "summary"], ["Auteur", "author"], ["Expertise auteur", "authorExpertise"],
    ["Date de publication", "publishedAt"], ["Date de consultation", "consultedAt"], ["Source", "source"],
    ["URL", "url"], ["Catégorie", "category"], ["Conséquences potentielles", "potentialImpact"],
    ["Opportunités", "opportunities"], ["Menaces", "threats"]
  ];
  const csvEscape = (value) => `"${String(Array.isArray(value) ? value.join("; ") : (value ?? "")).replace(/"/g, '""')}"`;
  const header = [...columns.map(([label]) => label), "Score /10", "Statut"];
  const lines = [header, ...rows.map((article) => [
    ...columns.map(([, key]) => article[key]),
    scoreOf(article) ?? "",
    isAnalyzed(article) && scoreOf(article) !== null ? "Analysée automatiquement" : "En attente d’analyse"
  ])].map((row) => row.map(csvEscape).join(";"));
  const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `veille-norauto-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function setupInteractions() {
  ["search-input", "category-filter", "period-filter", "reliability-filter", "competitor-filter", "sort-filter"].forEach((id) => {
    $(`#${id}`).addEventListener(id === "search-input" ? "input" : "change", renderArticles);
  });
  $("#export-button").addEventListener("click", exportCsv);
  $("#refresh-button").addEventListener("click", async () => {
    const button = $("#refresh-button");
    button.disabled = true;
    button.innerHTML = '<span aria-hidden="true">↻</span> Rechargement…';
    try { await loadData(); }
    catch (error) { window.alert(`Actualisation impossible : ${error.message}`); }
    finally { button.disabled = false; button.innerHTML = '<span aria-hidden="true">↻</span> Actualiser'; }
  });
  $("#clear-local-scores").addEventListener("click", () => {
    if (window.confirm("Effacer toutes les évaluations locales de ce navigateur ?")) {
      localStorage.removeItem(LOCAL_SCORE_KEY);
      renderAll();
    }
  });
  $("#menu-toggle").addEventListener("click", () => {
    const nav = $("#primary-nav");
    const open = nav.classList.toggle("open");
    $("#menu-toggle").setAttribute("aria-expanded", String(open));
  });
  document.querySelectorAll("[data-category-link]").forEach((link) => link.addEventListener("click", () => {
    $("#category-filter").value = link.dataset.categoryLink;
    renderArticles();
    $("#primary-nav").classList.remove("open");
    $("#menu-toggle").setAttribute("aria-expanded", "false");
  }));
}

setupInteractions();
loadData().catch((error) => {
  $("#last-refresh").textContent = "Échec du chargement des données.";
  $("#article-list").innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
  $("#results-count").textContent = "Données indisponibles";
  $("#empty-state").hidden = true;
});
