const LS_SETTINGS = "wnmh_settings_v1";
const LS_EDITS = "wnmh_edits_v1";
const LS_LOCAL_ITEMS = "wnmh_local_items_v1";

const state = {
  isLocalApi: false,
  history: [],
  itemsCache: new Map(),
  activeItem: null,
  settings: loadJson(LS_SETTINGS, { repo: "", branch: "main", token: "" }),
  edits: loadJson(LS_EDITS, {}),
  localItems: loadJson(LS_LOCAL_ITEMS, {}),
};

const $ = (id) => document.getElementById(id);

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function toast(msg, ms = 2400) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), ms);
}

function setStatus(msg, isError = false) {
  const bar = $("statusBar");
  if (!msg) {
    bar.classList.add("hidden");
    return;
  }
  bar.textContent = msg;
  bar.style.borderColor = isError ? "rgba(255,92,92,0.5)" : "var(--border)";
  bar.classList.remove("hidden");
}

function escapeXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeCsv(val = "") {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function safeFilename(str = "book") {
  return (
    String(str)
      .replace(/[\\/:*?"<>|]/g, "_")
      .trim()
      .slice(0, 80) || "book"
  );
}

function downloadBlob(content, filename, mime) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function guessRepoFromPagesUrl() {
  const host = location.hostname;
  if (!host.endsWith(".github.io")) return "";
  const owner = host.replace(/\.github\.io$/, "");
  const parts = location.pathname.split("/").filter(Boolean);
  const repo = parts[0] || "";
  return owner && repo ? `${owner}/${repo}` : "";
}

async function detectMode() {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (res.ok) {
      const j = await res.json();
      if (j.ok && j.mode === "local") {
        state.isLocalApi = true;
        $("modeBadge").textContent = "로컬 즉시 조회 모드";
        $("modeBadge").className = "badge badge-ok";
        return;
      }
    }
  } catch {
    // GitHub Pages mode
  }
  state.isLocalApi = false;
  if (!state.settings.repo) {
    state.settings.repo = guessRepoFromPagesUrl();
    saveJson(LS_SETTINGS, state.settings);
  }
  const configured = Boolean(state.settings.repo && state.settings.token);
  $("modeBadge").textContent = configured
    ? "GitHub Actions 연동됨"
    : "GitHub Pages (읽기 전용 · 토큰 설정 시 실행 가능)";
  $("modeBadge").className = configured ? "badge badge-ok" : "badge badge-warn";
}

function mergeWithEdits(item) {
  const e = state.edits[item.key];
  if (!e) return item;
  return {
    ...item,
    ...e,
    tags: Array.isArray(e.tags) ? e.tags : item.tags,
  };
}

function getAllHistorySummaries() {
  const byKey = new Map();
  for (const h of state.history) {
    byKey.set(h.key, mergeWithEdits(h));
  }
  for (const [k, item] of Object.entries(state.localItems)) {
    if (!byKey.has(k)) byKey.set(k, mergeWithEdits(item));
  }
  return [...byKey.values()].sort((a, b) =>
    String(b.fetchedAt || "").localeCompare(String(a.fetchedAt || ""))
  );
}

async function loadHistory() {
  try {
    const url = state.isLocalApi
      ? "/api/history"
      : `./data/history.json?t=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      state.history = Array.isArray(data) ? data : [];
    }
  } catch {
    // ignore
  }
  renderHistory();
}

async function loadItemDetail(key) {
  if (state.localItems[key]) return mergeWithEdits(state.localItems[key]);
  if (state.itemsCache.has(key)) return mergeWithEdits(state.itemsCache.get(key));
  try {
    const res = await fetch(`./data/items/${encodeURIComponent(key)}.json?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const item = await res.json();
      state.itemsCache.set(key, item);
      return mergeWithEdits(item);
    }
  } catch {
    // fallback to summary
  }
  const summary = state.history.find((h) => h.key === key);
  return summary ? mergeWithEdits(summary) : null;
}

function renderHistory() {
  const listEl = $("historyList");
  const filter = $("historyFilter").value.trim().toLowerCase();
  const rows = getAllHistorySummaries().filter((h) => {
    if (!filter) return true;
    const hay = `${h.title || ""} ${h.author || ""} ${h.publisher || ""} ${h.key || ""}`.toLowerCase();
    return hay.includes(filter);
  });
  $("historyCount").textContent = String(rows.length);
  listEl.innerHTML = "";
  if (rows.length === 0) {
    listEl.innerHTML = `<div class="hint">저장된 기록이 없습니다.</div>`;
    return;
  }
  for (const h of rows) {
    const div = document.createElement("div");
    div.className = "hist-item" + (state.activeItem?.key === h.key ? " active" : "");
    const coverSrc = h.coverLocalPath ? `./${h.coverLocalPath}` : h.coverUrl || "";
    const thumb = coverSrc
      ? `<img class="hist-thumb" src="${escapeXml(coverSrc)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" />`
      : `<div class="hist-thumb"></div>`;
    div.innerHTML = `${thumb}<div class="hist-body"><div class="hist-title">${escapeXml(
      h.title || h.key
    )}</div><div class="hist-sub">${escapeXml(
      [h.author, h.episodeDisplay, h.ratingText].filter(Boolean).join(" · ") || h.key
    )}</div></div>`;
    div.addEventListener("click", async () => {
      const item = await loadItemDetail(h.key);
      if (item) selectItem(item);
    });
    listEl.appendChild(div);
  }
}

function valOrEmpty(v, blankMode) {
  const s = v == null ? "" : String(v).trim();
  if (s) return s;
  return blankMode ? "" : "미확인";
}

function buildFormattedText(item, blankMode = true) {
  const v = (x) => valOrEmpty(x, blankMode);
  const linksBlock = (item.platformLinks || [])
    .filter((l) => l.url)
    .map((l) => `${l.platform} (ID ${l.id}):\n\`\`\`text\n${l.url}\n\`\`\``)
    .join("\n");
  const coverUrls = item.coverUrls?.length
    ? item.coverUrls
    : item.coverUrl
      ? [{ platform: "표지", url: item.coverUrl }]
      : [];
  const coversBlock = coverUrls
    .filter((c) => c.url)
    .map((c) => `${c.platform}:\n\`\`\`text\n${c.url}\n\`\`\``)
    .join("\n");
  const tagsText = Array.isArray(item.tags)
    ? item.tags.map((t) => String(t).replace(/^#+/, "").trim()).filter(Boolean).join(", ")
    : "";

  const lines = [
    `**1. 제목.** ${v(item.title)}`,
    `**2. 평점.** ${v(item.ratingText)}`,
    `**3. 작가.** ${v(item.author)}`,
    `**4. 장르.** ${v(item.genre)}`,
    `**5. 출판사.** ${v(item.publisher)}`,
    `**6. 연재처.** ${v(item.platforms)}`,
    `**7. 연재처 링크.**${linksBlock ? `\n${linksBlock}` : blankMode ? "" : " 미확인"}`,
    `**8. 연재화수.** ${v(item.episodeDisplay)}`,
    `**9. 연재 기간.** ${v(item.serialPeriod)}`,
    `**10. 출판일자.** ${v(item.publishDate)}`,
    `**11. 이용 등급.** ${v(item.ageRating)}`,
    `**12. 평가.** ${v(item.evaluation)}`,
    `**13. 줄거리.**${item.synopsis ? `\n${item.synopsis}` : blankMode ? "" : " 미확인"}`,
    `**14. 주요 등장 인물 관계.**${item.characters ? `\n${item.characters}` : blankMode ? "" : " 미확인"}`,
    `**15. 주요 비평.**${item.critique ? `\n${item.critique}` : blankMode ? "" : " 미확인"}`,
    `**16. 표지 정보.**${coversBlock ? `\n${coversBlock}` : blankMode ? "" : " 미확인"}`,
    `**17. 태그 또는 키워드.** ${v(tagsText)}`,
  ];
  return lines.join("\n\n");
}

function buildCalibreCommentsHtml(item) {
  const parts = [];
  if (item.synopsis) parts.push(`<p>${escapeXml(item.synopsis).replace(/\n/g, "<br/>")}</p>`);
  const extra = [];
  if (item.episodeDisplay) extra.push(`연재화수: ${escapeXml(item.episodeDisplay)}`);
  if (item.serialPeriod) extra.push(`연재기간: ${escapeXml(item.serialPeriod)}`);
  if (item.ageRating) extra.push(`이용등급: ${escapeXml(item.ageRating)}`);
  if (item.ratingText) extra.push(`원본평점: ${escapeXml(item.ratingText)}`);
  if (item.evaluation) extra.push(`평가: ${escapeXml(item.evaluation)}`);
  if (extra.length) parts.push(`<p>${extra.join("<br/>")}</p>`);
  if (item.characters) {
    parts.push(`<p><b>주요 등장인물 관계</b><br/>${escapeXml(item.characters).replace(/\n/g, "<br/>")}</p>`);
  }
  if (item.critique) {
    parts.push(`<p><b>주요 비평</b><br/>${escapeXml(item.critique).replace(/\n/g, "<br/>")}</p>`);
  }
  const links = (item.platformLinks || []).filter((l) => l.url);
  if (links.length) {
    parts.push(
      `<p><b>링크</b><br/>${links
        .map((l) => `${escapeXml(l.platform)}: ${escapeXml(l.url)}`)
        .join("<br/>")}</p>`
    );
  }
  return parts.join("\n");
}

function buildIdentifiersList(item) {
  const ids = item.ids || {};
  const list = [];
  if (ids.naver) list.push({ scheme: "naver", val: ids.naver });
  if (ids.ridi) list.push({ scheme: "ridi", val: ids.ridi });
  if (ids.kakao) list.push({ scheme: "kakao", val: ids.kakao });
  return list;
}

// Standard Calibre OPF ONLY (NO custom columns / NO calibre:user_metadata)
function buildCalibreOpf(item) {
  const title = item.title || "";
  const author = item.author || "";
  const publisher = item.publisher || "";
  const pubdate = item.publishDate ? `${item.publishDate}T00:00:00+09:00` : "";
  const comments = buildCalibreCommentsHtml(item);
  const tags = Array.isArray(item.tags)
    ? item.tags.map((t) => String(t).replace(/^#+/, "").trim()).filter(Boolean)
    : [];
  const identifiers = buildIdentifiersList(item);
  const rating =
    item.calibreRating !== "" && item.calibreRating != null && !Number.isNaN(Number(item.calibreRating))
      ? String(Math.min(10, Math.max(0, Math.round(Number(item.calibreRating)))))
      : "";

  const lines = [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uuid_id" version="2.0">`,
    `  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">`,
    `    <dc:title>${escapeXml(title)}</dc:title>`,
    `    <dc:creator opf:role="aut">${escapeXml(author)}</dc:creator>`,
    `    <dc:publisher>${escapeXml(publisher)}</dc:publisher>`,
    `    <dc:date>${escapeXml(pubdate)}</dc:date>`,
    `    <dc:language>ko</dc:language>`,
    `    <dc:description>${escapeXml(comments)}</dc:description>`,
  ];
  for (const tag of tags) {
    lines.push(`    <dc:subject>${escapeXml(tag)}</dc:subject>`);
  }
  for (const id of identifiers) {
    lines.push(`    <dc:identifier opf:scheme="${escapeXml(id.scheme)}">${escapeXml(id.val)}</dc:identifier>`);
  }
  if (rating !== "") {
    lines.push(`    <meta name="calibre:rating" content="${escapeXml(rating)}"/>`);
  }
  lines.push(`  </metadata>`);
  lines.push(`  <manifest/>`);
  lines.push(`  <spine/>`);
  lines.push(`</package>`);
  return lines.join("\n");
}

function buildCalibreCsv(items) {
  const header = [
    "title",
    "authors",
    "publisher",
    "pubdate",
    "rating",
    "tags",
    "identifiers",
    "comments",
    "cover",
  ];
  const rows = [header.join(",")];
  for (const item of items) {
    const tags = Array.isArray(item.tags)
      ? item.tags.map((t) => String(t).replace(/^#+/, "").trim()).filter(Boolean).join(", ")
      : "";
    const ids = buildIdentifiersList(item)
      .map((x) => `${x.scheme}:${x.val}`)
      .join(",");
    const rating =
      item.calibreRating !== "" && item.calibreRating != null ? String(item.calibreRating) : "";
    const cover = item.coverLocalPath || item.coverUrls?.[0]?.url || item.coverUrl || "";
    const row = [
      item.title || "",
      item.author || "",
      item.publisher || "",
      item.publishDate || "",
      rating,
      tags,
      ids,
      buildCalibreCommentsHtml(item),
      cover,
    ].map(escapeCsv);
    rows.push(row.join(","));
  }
  return "\uFEFF" + rows.join("\r\n");
}

function selectItem(item) {
  state.activeItem = item;
  $("emptyState").classList.add("hidden");
  $("resultContent").classList.remove("hidden");

  $("resultTitle").textContent = item.title || "(제목 없음)";
  $("resultSub").textContent = [
    item.author,
    item.publisher,
    item.genre,
    item.episodeDisplay,
    item.ratingText,
  ]
    .filter(Boolean)
    .join(" · ");

  const coverSrc = item.coverLocalPath
    ? `./${item.coverLocalPath}`
    : item.coverUrls?.[0]?.url || item.coverUrl || "";
  const img = $("coverPreview");
  const fb = $("coverFallback");
  if (coverSrc) {
    img.src = coverSrc;
    img.classList.remove("hidden");
    fb.classList.add("hidden");
    img.onerror = () => {
      img.classList.add("hidden");
      fb.classList.remove("hidden");
    };
  } else {
    img.classList.add("hidden");
    fb.classList.remove("hidden");
  }

  const badges = $("verifyBadges");
  badges.innerHTML = "";
  for (const v of item.verification || []) {
    const cls =
      v.status === "verified"
        ? "badge-ok"
        : v.status === "mismatch" || v.status === "auth_required"
          ? "badge-warn"
          : "badge-err";
    const label =
      v.status === "verified"
        ? "일치 검증"
        : v.status === "mismatch"
          ? "불일치 주의"
          : v.status === "auth_required"
            ? "로그인/성인인증 필요"
            : "조회 실패";
    const span = document.createElement("span");
    span.className = `badge ${cls}`;
    span.textContent = `${v.platform}: ${label} (HTTP ${v.httpStatus || "-"})`;
    badges.appendChild(span);
  }

  const dupBox = $("dupWarning");
  if (item.duplicates?.length) {
    dupBox.textContent = `중복 기록 감지: ${item.duplicates
      .map((d) => `${d.title || d.key} (${d.reason})`)
      .join(", ")}`;
    dupBox.classList.remove("hidden");
  } else {
    dupBox.classList.add("hidden");
  }

  // Fill edit fields
  document.querySelectorAll("[data-field]").forEach((el) => {
    const k = el.dataset.field;
    if (k === "tagsCsv") {
      el.value = Array.isArray(item.tags) ? item.tags.join(", ") : "";
    } else {
      el.value = item[k] ?? "";
    }
  });

  // Verify tab
  const vList = $("verifyList");
  vList.innerHTML = "";
  for (const v of item.verification || []) {
    const row = document.createElement("div");
    row.className = "verify-row";
    row.innerHTML = `<strong>${escapeXml(v.platform)}</strong> · ID: ${escapeXml(
      v.id || "-"
    )} · HTTP: ${escapeXml(v.httpStatus || "-")} · ${escapeXml(v.note || "")}`;
    vList.appendChild(row);
  }
  $("rawJsonPreview").textContent = JSON.stringify(item, null, 2);

  renderFormattedPreview();
  renderHistory();
}

function renderFormattedPreview() {
  if (!state.activeItem) return;
  const blankMode = $("chkEmptyAsBlank").checked;
  $("formattedPreview").textContent = buildFormattedText(state.activeItem, blankMode);
}

function collectEditedItem() {
  if (!state.activeItem) return null;
  const updated = { ...state.activeItem };
  document.querySelectorAll("[data-field]").forEach((el) => {
    const k = el.dataset.field;
    if (k === "tagsCsv") {
      updated.tags = el.value
        .split(",")
        .map((s) => s.replace(/^#+/, "").trim())
        .filter(Boolean);
    } else {
      updated[k] = el.value.trim();
    }
  });
  return updated;
}

async function saveEdits() {
  const updated = collectEditedItem();
  if (!updated) return;
  state.edits[updated.key] = {
    title: updated.title,
    ratingText: updated.ratingText,
    calibreRating: updated.calibreRating,
    author: updated.author,
    genre: updated.genre,
    publisher: updated.publisher,
    platforms: updated.platforms,
    episodeDisplay: updated.episodeDisplay,
    serialPeriod: updated.serialPeriod,
    publishDate: updated.publishDate,
    ageRating: updated.ageRating,
    evaluation: updated.evaluation,
    tags: updated.tags,
    synopsis: updated.synopsis,
    characters: updated.characters,
    critique: updated.critique,
  };
  saveJson(LS_EDITS, state.edits);
  state.itemsCache.set(updated.key, updated);
  if (state.localItems[updated.key]) {
    state.localItems[updated.key] = updated;
    saveJson(LS_LOCAL_ITEMS, state.localItems);
  }

  if (state.isLocalApi) {
    try {
      await fetch("/api/item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
    } catch {
      // keep localStorage save
    }
  }
  selectItem(updated);
  toast("수정 내용을 저장했습니다.");
}

function renderCandidates(data) {
  const box = $("candidatesBox");
  const all = [...(data.naver || []), ...(data.kakao || []), ...(data.ridi || [])];
  if (all.length === 0) {
    box.classList.add("hidden");
    setStatus("일치하는 후보가 없습니다. URL을 직접 입력해 보세요.", true);
    return;
  }
  box.innerHTML = "";
  for (const c of all) {
    const row = document.createElement("div");
    row.className = "cand-item";
    const label =
      c.platform === "naver"
        ? "네이버 시리즈"
        : c.platform === "kakao"
          ? "카카오페이지"
          : "리디북스";
    row.innerHTML = `<div class="cand-info">
      <div class="cand-title">[${label}] ${escapeXml(c.title)}</div>
      <div class="cand-meta">${escapeXml(
        [c.author, c.publisher, c.episodeInfo, c.score ? `평점 ${c.score}` : "", `ID ${c.id}`]
          .filter(Boolean)
          .join(" · ")
      )}</div>
    </div>
    <button class="btn btn-primary btn-tiny">선택 · 조회</button>`;
    row.querySelector("button").addEventListener("click", () => {
      box.classList.add("hidden");
      $("queryInput").value = c.url;
      if (c.platform === "naver") $("naverUrlInput").value = c.url;
      if (c.platform === "ridi") $("ridiUrlInput").value = c.url;
      if (c.platform === "kakao") $("kakaoUrlInput").value = c.url;
      doFetch();
    });
    box.appendChild(row);
  }
  box.classList.remove("hidden");
}

async function doSearch() {
  const q = $("queryInput").value.trim();
  if (!q) return toast("검색어를 입력하세요.");
  if (!state.isLocalApi) {
    setStatus("GitHub Pages 모드에서는 후보 검색 대신 [조회 · 저장]으로 GitHub Actions를 실행하거나 로컬 서버를 실행하세요.");
    return;
  }
  setStatus("네이버 시리즈 · 카카오페이지 · 리디북스 검색 중...");
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    setStatus(
      `후보 ${(data.naver?.length || 0) + (data.kakao?.length || 0) + (data.ridi?.length || 0)}건 검색됨`
    );
    renderCandidates(data);
  } catch (err) {
    setStatus(`검색 실패: ${err.message}`, true);
  }
}

async function dispatchGitHubWorkflow({ query, naverUrl, ridiUrl, kakaoUrl, downloadCover }) {
  const { repo, branch, token } = state.settings;
  if (!repo || !token) {
    $("settingsModal").classList.remove("hidden");
    setStatus("GitHub 연동 설정(owner/repo 및 토큰)을 먼저 입력하세요.", true);
    return;
  }
  const ghHeaders = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  setStatus("GitHub Actions 조회 워크플로 요청 중...");
  const startTime = Date.now() - 5000;
  const disp = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/fetch.yml/dispatches`,
    {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify({
        ref: branch || "main",
        inputs: {
          query,
          naver_url: naverUrl,
          ridi_url: ridiUrl,
          kakao_url: kakaoUrl,
          download_cover: Boolean(downloadCover),
        },
      }),
    }
  );
  if (!disp.ok) {
    const txt = await disp.text();
    throw new Error(`워크플로 실행 실패 (HTTP ${disp.status}): ${txt.slice(0, 180)}`);
  }

  setStatus("Actions 실행 대기 중... (보통 25~50초 소요)");
  let runId = null;
  for (let i = 0; i < 36; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const runsRes = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/fetch.yml/runs?per_page=5`,
      { headers: ghHeaders }
    );
    if (!runsRes.ok) continue;
    const runsJson = await runsRes.json();
    const runs = runsJson.workflow_runs || [];
    if (!runId) {
      const candidate = runs.find(
        (r) => new Date(r.created_at).getTime() >= startTime
      );
      if (candidate) runId = candidate.id;
    }
    const target = runId ? runs.find((r) => r.id === runId) : null;
    if (!target) continue;
    if (target.status === "completed") {
      if (target.conclusion !== "success") {
        throw new Error(`Actions 실패 (${target.conclusion}) — GitHub Actions 로그 확인`);
      }
      setStatus("조회 완료! GitHub Pages 반영 대기 후 기록을 불러오는 중...");
      await new Promise((r) => setTimeout(r, 4000));
      await loadHistory();
      toast("GitHub Actions 조회가 완료되었습니다. (Pages 반영까지 10~30초 걸릴 수 있음)");
      return;
    }
    setStatus(`Actions 실행 중 (${target.status})... ${i * 3}초 경과`);
  }
  setStatus("실행 시간이 길어집니다. 잠시 후 [새로고침]을 눌러 확인하세요.");
}

async function doFetch() {
  const query = $("queryInput").value.trim();
  const naverUrl = $("naverUrlInput").value.trim();
  const ridiUrl = $("ridiUrlInput").value.trim();
  const kakaoUrl = $("kakaoUrlInput").value.trim();
  const downloadCover = $("chkDownloadCover").checked;

  if (!query && !naverUrl && !ridiUrl && !kakaoUrl) {
    return toast("작품명 또는 URL을 입력하세요.");
  }

  $("btnFetch").disabled = true;
  try {
    if (state.isLocalApi) {
      setStatus("실시간 조회 및 교차 검증 중...");
      const res = await fetch("/api/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, naverUrl, ridiUrl, kakaoUrl, downloadCover, save: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (!data.title) {
        setStatus("정확히 일치하는 작품을 찾지 못했습니다. 후보 목록에서 선택하거나 URL을 입력하세요.", true);
        renderCandidates(data.candidates || {});
        return;
      }
      state.itemsCache.set(data.key, data);
      await loadHistory();
      selectItem(mergeWithEdits(data));
      setStatus(`조회 완료: ${data.title} (${data.key})`);
      toast("조회 및 저장 완료");
    } else {
      await dispatchGitHubWorkflow({ query, naverUrl, ridiUrl, kakaoUrl, downloadCover });
    }
  } catch (err) {
    setStatus(`오류: ${err.message}`, true);
  } finally {
    $("btnFetch").disabled = false;
  }
}

async function downloadActiveCover() {
  const item = state.activeItem;
  if (!item) return;
  const localSrc = item.coverLocalPath ? `./${item.coverLocalPath}` : "";
  const remoteUrl = item.coverUrls?.[0]?.url || item.coverUrl || "";
  if (localSrc) {
    try {
      const r = await fetch(localSrc);
      if (r.ok) {
        const blob = await r.blob();
        const ext = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
        downloadBlob(blob, `${safeFilename(item.title)}_cover.${ext}`, blob.type);
        return;
      }
    } catch {
      // fallback
    }
  }
  if (state.isLocalApi && remoteUrl) {
    location.href = `/api/cover?url=${encodeURIComponent(remoteUrl)}`;
    return;
  }
  if (remoteUrl) {
    window.open(remoteUrl.replace(/#.*$/, ""), "_blank", "noopener");
    toast("새 탭에서 원본 표지를 열었습니다. (저장소 저장 옵션 사용 시 바로 다운로드 가능)");
  } else {
    toast("표지 URL이 없습니다.");
  }
}

function bindEvents() {
  $("btnSearch").addEventListener("click", doSearch);
  $("btnFetch").addEventListener("click", doFetch);
  $("queryInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") doFetch();
  });
  $("btnRefreshHistory").addEventListener("click", loadHistory);
  $("historyFilter").addEventListener("input", renderHistory);
  $("chkEmptyAsBlank").addEventListener("change", renderFormattedPreview);

  $("btnCopyFormat").addEventListener("click", async () => {
    if (!state.activeItem) return;
    const text = buildFormattedText(collectEditedItem(), $("chkEmptyAsBlank").checked);
    await navigator.clipboard.writeText(text);
    toast("1~17번 고정 서식을 복사했습니다.");
  });

  $("btnDownloadOpf").addEventListener("click", () => {
    if (!state.activeItem) return;
    const item = collectEditedItem();
    const opf = buildCalibreOpf(item);
    downloadBlob(opf, `${safeFilename(item.title)}.opf`, "application/oebps-package+xml;charset=utf-8");
    toast("Calibre OPF를 다운로드했습니다.");
  });

  $("btnDownloadCover").addEventListener("click", downloadActiveCover);

  $("btnCopyCalibredb").addEventListener("click", async () => {
    if (!state.activeItem) return;
    const fn = `${safeFilename(state.activeItem.title)}.opf`;
    const cmd = `calibredb set_metadata <책ID> "${fn}"`;
    await navigator.clipboard.writeText(cmd);
    toast("calibredb 명령어를 복사했습니다.");
  });

  $("btnRefetch").addEventListener("click", () => {
    if (!state.activeItem) return;
    const ids = state.activeItem.ids || {};
    $("queryInput").value = state.activeItem.title || "";
    $("naverUrlInput").value = ids.naver || "";
    $("ridiUrlInput").value = ids.ridi || "";
    $("kakaoUrlInput").value = ids.kakao || "";
    doFetch();
  });

  $("btnSaveEdits").addEventListener("click", saveEdits);

  $("btnExportCsvAll").addEventListener("click", async () => {
    const summaries = getAllHistorySummaries();
    if (summaries.length === 0) return toast("내보낼 기록이 없습니다.");
    const fullItems = await Promise.all(
      summaries.map((s) => loadItemDetail(s.key).then((x) => x || s))
    );
    const csv = buildCalibreCsv(fullItems);
    downloadBlob(csv, "calibre_import.csv", "text/csv;charset=utf-8");
    toast(`Calibre CSV(${fullItems.length}건)를 다운로드했습니다.`);
  });

  $("btnExportJson").addEventListener("click", () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      history: state.history,
      edits: state.edits,
      localItems: state.localItems,
    };
    downloadBlob(JSON.stringify(payload, null, 2), "webnovel-meta-hub-backup.json", "application/json");
    toast("검색 기록 백업 JSON을 저장했습니다.");
  });

  $("inputImportJson").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.edits && typeof data.edits === "object") {
        state.edits = { ...state.edits, ...data.edits };
        saveJson(LS_EDITS, state.edits);
      }
      if (data.localItems && typeof data.localItems === "object") {
        state.localItems = { ...state.localItems, ...data.localItems };
        saveJson(LS_LOCAL_ITEMS, state.localItems);
      }
      if (Array.isArray(data.history)) {
        for (const h of data.history) {
          if (h?.key && !state.localItems[h.key]) state.localItems[h.key] = h;
        }
        saveJson(LS_LOCAL_ITEMS, state.localItems);
      }
      renderHistory();
      toast("기록을 복원했습니다.");
    } catch (err) {
      toast(`복원 실패: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  });

  // Tabs
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const id = btn.dataset.tab;
      if (id === "formatted") {
        $("tabFormatted").classList.add("active");
        renderFormattedPreview();
      } else if (id === "edit") {
        $("tabEdit").classList.add("active");
      } else if (id === "verify") {
        $("tabVerify").classList.add("active");
      }
    });
  });

  // Settings modal
  $("btnSettings").addEventListener("click", () => {
    $("cfgRepo").value = state.settings.repo || "";
    $("cfgBranch").value = state.settings.branch || "main";
    $("cfgToken").value = state.settings.token || "";
    $("settingsModal").classList.remove("hidden");
  });
  $("btnCloseSettings").addEventListener("click", () => $("settingsModal").classList.add("hidden"));
  $("btnSaveSettings").addEventListener("click", async () => {
    state.settings = {
      repo: $("cfgRepo").value.trim(),
      branch: $("cfgBranch").value.trim() || "main",
      token: $("cfgToken").value.trim(),
    };
    saveJson(LS_SETTINGS, state.settings);
    $("settingsModal").classList.add("hidden");
    await detectMode();
    toast("설정을 저장했습니다.");
  });
  $("btnClearSettings").addEventListener("click", async () => {
    state.settings = { repo: "", branch: "main", token: "" };
    saveJson(LS_SETTINGS, state.settings);
    $("cfgRepo").value = "";
    $("cfgBranch").value = "main";
    $("cfgToken").value = "";
    await detectMode();
    toast("설정을 초기화했습니다.");
  });
}

(async function init() {
  bindEvents();
  await detectMode();
  await loadHistory();
  const all = getAllHistorySummaries();
  if (all.length > 0) {
    const first = await loadItemDetail(all[0].key);
    if (first) selectItem(first);
  }
})();
