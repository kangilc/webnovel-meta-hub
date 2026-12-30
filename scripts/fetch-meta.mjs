import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, "..");
export const DATA_DIR = path.join(ROOT_DIR, "docs", "data");
export const ITEMS_DIR = path.join(DATA_DIR, "items");
export const COVERS_DIR = path.join(DATA_DIR, "covers");
export const HISTORY_PATH = path.join(DATA_DIR, "history.json");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function decodeEntities(str = "") {
  return String(str)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripTags(html = "") {
  return decodeEntities(
    String(html)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t\r]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripTagsMultiline(html = "") {
  return decodeEntities(
    String(html)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeText(str = "") {
  return String(str)
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[《》〈〉「」『』\[\]().,!?'":;_~·\-]/g, "");
}

function getMeta(html, attrName, attrVal) {
  const re = new RegExp(
    `<meta[^>]+${attrName}=["']${attrVal}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    "i"
  );
  const m = html.match(re);
  if (m) return decodeEntities(m[1]).trim();
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+${attrName}=["']${attrVal}["'][^>]*>`,
    "i"
  );
  const m2 = html.match(re2);
  return m2 ? decodeEntities(m2[1]).trim() : "";
}

function extractNaverId(input = "") {
  const s = String(input).trim();
  if (!s) return "";
  const m = s.match(/productNo=(\d+)/i);
  if (m) return m[1];
  if (/^\d{5,}$/.test(s)) return s;
  return "";
}

function extractRidiId(input = "") {
  const s = String(input).trim();
  if (!s) return "";
  const m = s.match(/ridibooks\.com\/books\/(\d+)/i);
  if (m) return m[1];
  if (/^\d{5,}$/.test(s)) return s;
  return "";
}

function extractMunpiaId(input = "") {
  const s = String(input).trim();
  if (!s) return "";
  const m = s.match(/munpia\.com\/(?:novel\/detail\/)?(\d+)/i);
  if (m) return m[1];
  if (/^\d{4,}$/.test(s)) return s;
  return "";
}

function detectPlatformFromQuery(query = "") {
  const s = String(query).trim();
  if (/series\.naver\.com/i.test(s)) return { platform: "naver", id: extractNaverId(s) };
  if (/ridibooks\.com/i.test(s)) return { platform: "ridi", id: extractRidiId(s) };
  if (/munpia\.com/i.test(s)) return { platform: "munpia", id: extractMunpiaId(s) };
  return { platform: "search", id: "" };
}

function dateOnly(str = "") {
  const m = String(str).match(/(\d{4})[-./](\d{2})[-./](\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

function formatKoreanDate(str = "") {
  const d = dateOnly(str);
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return `${y}년 ${Number(m)}월 ${Number(day)}일`;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      headers: { "User-Agent": UA, ...(options.headers || {}) },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function searchNaver(query) {
  const url = `https://series.naver.com/search/search.series?t=novel&fs=novel&q=${encodeURIComponent(
    query
  )}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return { url, status: res.status, candidates: [] };
  const html = await res.text();
  const listMatch = html.match(/<ul class="lst_list">([\s\S]*?)<\/ul>/i);
  if (!listMatch) return { url, status: res.status, candidates: [] };

  const candidates = [];
  const liRegex = /<li>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = liRegex.exec(listMatch[1])) !== null) {
    const block = m[1];
    const idMatch = block.match(/detail\.series\?productNo=(\d+)/i);
    if (!idMatch) continue;
    const id = idMatch[1];
    const titleRaw =
      (block.match(/<a[^>]+class="N=a:nov\.title"[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || "";
    const title = stripTags(titleRaw)
      .replace(/\s*\(총\s*\d+화[^)]*\)\s*$/i, "")
      .trim();
    const author = stripTags(
      (block.match(/<span class="author">([\s\S]*?)<\/span>/i) || [])[1] || ""
    );
    const score = stripTags(
      (block.match(/<em class="score_num">([\s\S]*?)<\/em>/i) || [])[1] || ""
    );
    const epInfo = stripTags(
      (block.match(/<span class="ellipsis">(총\s*\d+화[^<]*)<\/span>/i) || [])[1] || ""
    );
    const desc = stripTags(
      (block.match(/<p class="dsc">([\s\S]*?)<\/p>/i) || [])[1] || ""
    );
    const thumbRaw = (block.match(/<img[^>]+src="([^"]+)"/i) || [])[1] || "";
    const thumb = thumbRaw ? thumbRaw.replace(/\?type=[^&]+$/i, "") : "";
    const dateMatch = block.match(/\d{4}\.\d{2}\.\d{2}/);
    candidates.push({
      platform: "naver",
      id,
      url: `https://series.naver.com/novel/detail.series?productNo=${id}`,
      title,
      author,
      publisher: "",
      score,
      episodeInfo: epInfo,
      lastDate: dateMatch ? dateOnly(dateMatch[0]) : "",
      desc,
      coverUrl: thumb,
    });
  }
  return { url, status: res.status, candidates };
}

export async function fetchNaverDetail(productNo) {
  const url = `https://series.naver.com/novel/detail.series?productNo=${productNo}`;
  const out = {
    platform: "naver",
    platformName: "네이버 시리즈",
    id: String(productNo),
    url,
    httpStatus: 0,
    ok: false,
    error: "",
    title: "",
    author: "",
    publisher: "",
    genre: "",
    status: "",
    ageRating: "",
    score: "",
    scoreScale: 10,
    downloadCount: "",
    commentCount: "",
    totalEpisodes: "",
    freeEpisodes: "",
    firstEpisodeDate: "",
    firstEpisodeTimestamp: "",
    lastEpisodeDate: "",
    lastEpisodeTimestamp: "",
    synopsis: "",
    coverUrl: "",
    tags: [],
  };

  try {
    const res = await fetchWithTimeout(url);
    out.httpStatus = res.status;
    if (!res.ok) {
      out.error = `HTTP ${res.status}`;
      return out;
    }
    const html = await res.text();
    const ogTitle = getMeta(html, "property", "og:title");
    if (!ogTitle) {
      out.error = "상세 페이지 메타데이터 없음";
      return out;
    }
    out.title = ogTitle;

    const infoBlock =
      (html.match(/<li class="info_lst">([\s\S]*?)<\/ul>/i) || [])[1] || "";
    if (infoBlock) {
      const spans = [];
      const re = /<(?:li|span|a)[^>]*>([^<]+)<\/(?:li|span|a)>/gi;
      let sm;
      while ((sm = re.exec(infoBlock)) !== null) {
        const t = decodeEntities(sm[1]).trim();
        if (t) spans.push(t);
      }
      const cleanInfo = stripTags(infoBlock);
      if (/완결/.test(cleanInfo)) out.status = "완결";
      else if (/연재중/.test(cleanInfo)) out.status = "연재중";
      else if (/휴재/.test(cleanInfo)) out.status = "휴재";

      const genreMatch = infoBlock.match(
        /genreCategoryCode=[^"]*"[^>]*>([^<]+)</i
      );
      if (genreMatch) out.genre = decodeEntities(genreMatch[1]).trim();
      else {
        const liTexts = [...infoBlock.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map(
          (m) => stripTags(m[1])
        );
        for (const lt of liTexts) {
          if (
            lt &&
            !/연재중|완결|휴재|글\s|그림\s|출판사|이용가|관람가|세/.test(lt) &&
            lt.length <= 20
          ) {
            out.genre = lt;
            break;
          }
        }
      }

      const authorMatch = infoBlock.match(/글\s*<[^>]+>([^<]+)</i) ||
        cleanInfo.match(/글\s+([^\s]+(?:\s+[^\s]+)?)(?=\s+그림|\s+출판사|\s+전체|\s+\d+세|$)/);
      if (authorMatch) out.author = decodeEntities(authorMatch[1]).trim();

      const pubMatch = infoBlock.match(/출판사\s*<\/span>\s*<[^>]+>([^<]+)</i) ||
        infoBlock.match(/출판사[^<]*<a[^>]*>([^<]+)</i) ||
        cleanInfo.match(/출판사\s+(.+?)(?=\s+전체|\s+\d+세|$)/);
      if (pubMatch) out.publisher = decodeEntities(pubMatch[1]).trim();

      const ageMatch = cleanInfo.match(/(전체\s*이용가|15세\s*이용가|19세\s*이용가|12세\s*이용가|청소년\s*이용불가)/);
      if (ageMatch) out.ageRating = ageMatch[1].replace(/\s+/g, " ").trim();
    }

    const scoreMatch = html.match(/<div class="score_area">[\s\S]*?<em>([\d.]+)<\/em>/i);
    if (scoreMatch) out.score = scoreMatch[1].trim();

    const dlMatch = html.match(/class="[^"]*download[^"]*"[^>]*>\s*<span>([^<]+)<\/span>/i);
    if (dlMatch) out.downloadCount = decodeEntities(dlMatch[1]).trim();

    const cmtMatch = html.match(/id="commentCount"[^>]*>(\d+)<\/span>/i);
    if (cmtMatch) out.commentCount = cmtMatch[1].trim();

    const totalEpMatch = html.match(/class="end_total_episode"[^>]*>[\s\S]*?총\s*(\d+)\s*화/i);
    if (totalEpMatch) out.totalEpisodes = totalEpMatch[1].trim();

    const synFullMatch = html.match(
      /<div class="_synopsis"[^>]*style="display:\s*none"[^>]*>([\s\S]*?)<span class="al_r">/i
    );
    if (synFullMatch) {
      out.synopsis = stripTagsMultiline(synFullMatch[1]);
    } else {
      const synShortMatch = html.match(
        /<div class="_synopsis"[^>]*>([\s\S]*?)<span class="al_r">/i
      );
      if (synShortMatch) {
        out.synopsis = stripTagsMultiline(synShortMatch[1]).replace(/\.\.\.\s*$/, "").trim();
      }
    }

    const ogImg = getMeta(html, "property", "og:image");
    if (ogImg) {
      out.coverUrl = ogImg.replace(/\?type=[^&]+$/i, "");
    }

    if (out.genre) out.tags.push(out.genre);

    // Fetch ASC & DESC episode JSON for exact dates and counts
    const [ascRes, descRes] = await Promise.all([
      fetchWithTimeout(
        `https://series.naver.com/novel/volumeList.series?productNo=${productNo}&sortOrder=ASC&page=1`
      ).catch(() => null),
      fetchWithTimeout(
        `https://series.naver.com/novel/volumeList.series?productNo=${productNo}&sortOrder=DESC&page=1`
      ).catch(() => null),
    ]);

    if (ascRes && ascRes.ok) {
      const ascJson = await ascRes.json();
      const list = Array.isArray(ascJson.resultData) ? ascJson.resultData : [];
      if (list.length > 0) {
        const first = list[0];
        if (!out.title && first.productName) out.title = String(first.productName).trim();
        if (!out.author && first.writingAuthorName) {
          out.author = String(first.writingAuthorName).trim();
        }
        if (!out.totalEpisodes && first.totalVolumeCount) {
          out.totalEpisodes = String(first.totalVolumeCount);
        }
        if (!out.ageRating && first.seeingGradeCodeTypeDescription) {
          out.ageRating = String(first.seeingGradeCodeTypeDescription).trim();
        }
        if (first.lastVolumeUpdateDate) {
          out.firstEpisodeTimestamp = String(first.lastVolumeUpdateDate).trim();
          out.firstEpisodeDate = dateOnly(out.firstEpisodeTimestamp);
        }
        const freeCount = list.filter((e) => e.freeYn === "Y").length;
        if (freeCount > 0) out.freeEpisodes = String(freeCount);
      }
    }

    if (descRes && descRes.ok) {
      const descJson = await descRes.json();
      const list = Array.isArray(descJson.resultData) ? descJson.resultData : [];
      if (list.length > 0) {
        const last = list[0];
        if (!out.totalEpisodes && last.totalVolumeCount) {
          out.totalEpisodes = String(last.totalVolumeCount);
        }
        if (last.lastVolumeUpdateDate) {
          out.lastEpisodeTimestamp = String(last.lastVolumeUpdateDate).trim();
          out.lastEpisodeDate = dateOnly(out.lastEpisodeTimestamp);
        }
      }
    }

    out.ok = Boolean(out.title);
    return out;
  } catch (err) {
    out.error = err?.message || String(err);
    return out;
  }
}

export async function searchRidi(query) {
  const url = `https://search-api.ridibooks.com/search?keyword=${encodeURIComponent(
    query
  )}&where=book&site=ridi-store&what=base&start=0&rows=10`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return { url, status: res.status, candidates: [] };
  const data = await res.json();
  const books = Array.isArray(data.books) ? data.books : [];
  const candidates = books.map((b) => ({
    platform: "ridi",
    id: String(b.b_id || ""),
    url: b.b_id ? `https://ridibooks.com/books/${b.b_id}` : "",
    title: stripTags(b.web_title_title || b.title || ""),
    author: stripTags(b.author || ""),
    publisher: stripTags(b.publisher || ""),
    score: b.buyer_rating_score != null ? String(b.buyer_rating_score) : "",
    episodeInfo: b.book_count
      ? `${b.book_count}${b.is_serial ? "화" : "권"}${b.is_series_complete ? " 완결" : ""}`
      : "",
    lastDate: "",
    desc: stripTags(b.desc || ""),
    coverUrl: b.b_id ? `https://img.ridicdn.net/cover/${b.b_id}/xxlarge#1` : "",
  }));
  return { url, status: res.status, candidates };
}

export async function fetchRidiDetail(bId, searchBook = null) {
  const url = `https://ridibooks.com/books/${bId}`;
  const out = {
    platform: "ridi",
    platformName: "리디북스",
    id: String(bId),
    url,
    httpStatus: 0,
    ok: false,
    error: "",
    title: "",
    author: "",
    publisher: "",
    genre: "",
    status: "",
    ageRating: "",
    score: "",
    scoreScale: 5,
    ratingCount: "",
    reviewCount: "",
    totalEpisodes: "",
    isSerial: false,
    firstEpisodeDate: "",
    lastEpisodeDate: "",
    publishDate: "",
    synopsis: "",
    coverUrl: "",
    tags: [],
  };

  try {
    let html = "";
    const res = await fetchWithTimeout(url);
    out.httpStatus = res.status;
    if (res.ok) {
      html = await res.text();
      out.title = getMeta(html, "property", "og:title");
      const ogImg = getMeta(html, "property", "og:image");
      if (ogImg) out.coverUrl = ogImg;
      const pubMatch =
        html.match(/"pubdate"\s*:\s*"([^"]+)"/i) ||
        html.match(/"open_date"\s*:\s*"([^"]+)"/i);
      if (pubMatch) out.publishDate = dateOnly(pubMatch[1]);
    }

    let book = searchBook;
    if (!book) {
      const kw = out.title || String(bId);
      const apiRes = await fetchWithTimeout(
        `https://search-api.ridibooks.com/search?keyword=${encodeURIComponent(
          kw
        )}&where=book&site=ridi-store&what=base&start=0&rows=10`
      ).catch(() => null);
      if (apiRes && apiRes.ok) {
        const apiJson = await apiRes.json();
        const books = Array.isArray(apiJson.books) ? apiJson.books : [];
        book = books.find((x) => String(x.b_id) === String(bId)) || null;
      }
    }

    if (book) {
      out.title = stripTags(book.web_title_title || book.title || out.title || "");
      out.author = stripTags(book.author || "");
      out.publisher = stripTags(book.publisher || "");
      out.genre = [book.parent_category_name, book.category_name]
        .filter(Boolean)
        .map((v) => String(v).trim())
        .join(" > ");
      out.isSerial = Boolean(book.is_serial);
      out.status = book.is_series_complete ? "완결" : book.is_serial ? "연재중" : "";
      if (book.age_limit === 19) out.ageRating = "19세 이용가";
      else if (book.age_limit === 15) out.ageRating = "15세 이용가";
      else if (book.age_limit === 12) out.ageRating = "12세 이용가";
      else if (book.age_limit === 0) out.ageRating = "전체 이용가";
      if (book.buyer_rating_score != null && book.buyer_rating_score !== "") {
        out.score = String(book.buyer_rating_score);
      }
      if (book.buyer_rating_count != null) out.ratingCount = String(book.buyer_rating_count);
      if (book.buyer_review_count != null) out.reviewCount = String(book.buyer_review_count);
      if (book.book_count != null) out.totalEpisodes = String(book.book_count);
      if (book.desc) out.synopsis = stripTagsMultiline(book.desc);
      if (Array.isArray(book.tags_info)) {
        out.tags = book.tags_info
          .map((t) => (typeof t === "string" ? t : t?.name || ""))
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (book.category_name && !out.tags.includes(String(book.category_name).trim())) {
        out.tags.unshift(String(book.category_name).trim());
      }
    }

    if (!out.coverUrl && res.ok) {
      out.coverUrl = `https://img.ridicdn.net/cover/${bId}/xxlarge#1`;
    }
    if (!res.ok && !book) {
      out.error = `HTTP ${res.status}`;
      return out;
    }

    out.ok = Boolean(out.title);
    return out;
  } catch (err) {
    out.error = err?.message || String(err);
    return out;
  }
}

export async function verifyMunpiaUrl(munpiaId) {
  const startUrl = `https://novel.munpia.com/${munpiaId}`;
  const out = {
    platform: "munpia",
    platformName: "문피아",
    id: String(munpiaId),
    url: `https://www.munpia.com/novel/detail/${munpiaId}`,
    inputUrl: startUrl,
    httpStatus: 0,
    ok: false,
    spaOnly: true,
    error: "",
  };
  try {
    const res = await fetchWithTimeout(startUrl, { redirect: "follow" });
    out.httpStatus = res.status;
    if (res.url) out.url = res.url;
    out.ok = res.ok;
    if (!res.ok) out.error = `HTTP ${res.status}`;
    return out;
  } catch (err) {
    out.error = err?.message || String(err);
    return out;
  }
}

function pickExactCandidate(candidates, query) {
  const nq = normalizeText(query);
  if (!nq || candidates.length === 0) return null;
  const exact = candidates.find((c) => normalizeText(c.title) === nq);
  if (exact) return exact;
  return null;
}

function detectImageExt(contentType = "", buf = Buffer.alloc(0)) {
  const ct = String(contentType).toLowerCase();
  if (ct.includes("png")) return ".png";
  if (ct.includes("webp")) return ".webp";
  if (ct.includes("jpeg") || ct.includes("jpg")) return ".jpg";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return ".jpg";
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return ".png";
  }
  if (
    buf.length >= 12 &&
    buf.slice(0, 4).toString("ascii") === "RIFF" &&
    buf.slice(8, 12).toString("ascii") === "WEBP"
  ) {
    return ".webp";
  }
  return ".jpg";
}

export async function downloadCoverImage(coverUrl, key) {
  if (!coverUrl) return { ok: false, path: "", url: "", bytes: 0 };
  const cleanUrl = coverUrl.replace(/#.*$/, "");
  try {
    const res = await fetchWithTimeout(cleanUrl);
    if (!res.ok) return { ok: false, path: "", url: coverUrl, bytes: 0 };
    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);
    if (buf.length < 256) return { ok: false, path: "", url: coverUrl, bytes: 0 };
    const ext = detectImageExt(res.headers.get("content-type"), buf);
    fs.mkdirSync(COVERS_DIR, { recursive: true });
    const filename = `${key}${ext}`;
    const fullPath = path.join(COVERS_DIR, filename);
    fs.writeFileSync(fullPath, buf);
    return {
      ok: true,
      path: `data/covers/${filename}`,
      url: coverUrl,
      bytes: buf.length,
    };
  } catch {
    return { ok: false, path: "", url: coverUrl, bytes: 0 };
  }
}

export function loadHistory() {
  if (!fs.existsSync(HISTORY_PATH)) return [];
  try {
    const raw = fs.readFileSync(HISTORY_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function makeItemKey(record) {
  if (record.ids?.naver) return `naver_${record.ids.naver}`;
  if (record.ids?.ridi) return `ridi_${record.ids.ridi}`;
  if (record.ids?.munpia) return `munpia_${record.ids.munpia}`;
  const hash = crypto
    .createHash("sha1")
    .update(record.title || record.query || String(Date.now()))
    .digest("hex")
    .slice(0, 10);
  return `item_${hash}`;
}

export function checkDuplicate(record, history) {
  const matches = [];
  for (const h of history) {
    if (h.key === record.key) {
      matches.push({ key: h.key, title: h.title, reason: "동일 키(ID) 재조회" });
      continue;
    }
    const sameNaver = record.ids?.naver && h.ids?.naver && record.ids.naver === h.ids.naver;
    const sameRidi = record.ids?.ridi && h.ids?.ridi && record.ids.ridi === h.ids.ridi;
    const sameMunpia =
      record.ids?.munpia && h.ids?.munpia && record.ids.munpia === h.ids.munpia;
    if (sameNaver || sameRidi || sameMunpia) {
      matches.push({ key: h.key, title: h.title, reason: "동일 플랫폼 작품 ID" });
    } else if (
      record.title &&
      h.title &&
      normalizeText(record.title) === normalizeText(h.title)
    ) {
      matches.push({ key: h.key, title: h.title, reason: "동일 제목" });
    }
  }
  return matches;
}

function buildRecord({ query, naver, ridi, munpia, candidates }) {
  const primary = naver?.ok ? naver : ridi?.ok ? ridi : null;
  const title = primary?.title || "";
  const author = primary?.author || (ridi?.ok ? ridi.author : "") || "";
  const publisher = primary?.publisher || (ridi?.ok ? ridi.publisher : "") || "";
  const genre =
    (naver?.ok && naver.genre) ||
    (ridi?.ok && ridi.genre) ||
    "";

  const platforms = [];
  const platformLinks = [];
  const coverUrls = [];
  const verification = [];

  if (naver) {
    if (naver.ok) {
      platforms.push("네이버 시리즈");
      platformLinks.push({ platform: "네이버 시리즈", id: naver.id, url: naver.url });
      if (naver.coverUrl) coverUrls.push({ platform: "네이버 시리즈", url: naver.coverUrl });
    }
    verification.push({
      platform: "네이버 시리즈",
      id: naver.id,
      url: naver.url,
      httpStatus: naver.httpStatus,
      status: naver.ok ? "verified" : "error",
      note: naver.ok
        ? `작품명(${naver.title}) · 작가(${naver.author || "빈값"}) · 출판사(${naver.publisher || "빈값"})`
        : naver.error || "조회 실패",
    });
  }

  if (ridi) {
    let status = ridi.ok ? "verified" : "error";
    let note = ridi.ok
      ? `작품명(${ridi.title}) · 작가(${ridi.author || "빈값"}) · 출판사(${ridi.publisher || "빈값"})`
      : ridi.error || "조회 실패";
    if (ridi.ok && naver?.ok) {
      const sameTitle = normalizeText(ridi.title) === normalizeText(naver.title);
      const sameAuthor =
        !ridi.author ||
        !naver.author ||
        normalizeText(ridi.author) === normalizeText(naver.author);
      if (!sameTitle || !sameAuthor) {
        status = "mismatch";
        note = `네이버 시리즈와 불일치 의심 (${ridi.title} / ${ridi.author})`;
      }
    }
    if (ridi.ok) {
      platforms.push("리디북스");
      platformLinks.push({ platform: "리디북스", id: ridi.id, url: ridi.url });
      if (ridi.coverUrl) coverUrls.push({ platform: "리디북스", url: ridi.coverUrl });
    }
    verification.push({
      platform: "리디북스",
      id: ridi.id,
      url: ridi.url,
      httpStatus: ridi.httpStatus,
      status,
      note,
    });
  }

  if (munpia) {
    if (munpia.ok) {
      platforms.push("문피아");
      platformLinks.push({ platform: "문피아", id: munpia.id, url: munpia.url });
    }
    verification.push({
      platform: "문피아",
      id: munpia.id,
      url: munpia.url,
      httpStatus: munpia.httpStatus,
      status: munpia.ok ? "spa_only" : "error",
      note: munpia.ok
        ? "HTTP 200 최종 URL 확인 (SPA 구조로 본문 메타데이터는 직접 파싱 불가)"
        : munpia.error || "조회 실패",
    });
  }

  const ratingParts = [];
  if (naver?.ok && naver.score) {
    ratingParts.push(`네이버 시리즈 ${naver.score}/10`);
  }
  if (ridi?.ok && ridi.score) {
    ratingParts.push(
      `리디북스 ${ridi.score}/5${ridi.ratingCount ? ` (${ridi.ratingCount}명)` : ""}`
    );
  }

  // Calibre rating uses 0..10 integer scale (half-stars = 1..10)
  let calibreRating = "";
  if (naver?.ok && naver.score && !Number.isNaN(Number(naver.score))) {
    calibreRating = String(Math.min(10, Math.max(0, Math.round(Number(naver.score)))));
  } else if (ridi?.ok && ridi.score && !Number.isNaN(Number(ridi.score))) {
    calibreRating = String(Math.min(10, Math.max(0, Math.round(Number(ridi.score) * 2))));
  }

  const epNum =
    (naver?.ok && naver.totalEpisodes) || (ridi?.ok && ridi.totalEpisodes) || "";
  const epStatus = (naver?.ok && naver.status) || (ridi?.ok && ridi.status) || "";
  const episodeDisplay = epNum
    ? epStatus === "완결"
      ? `${epNum}完`
      : `${epNum}화 (${epStatus || "미확인"})`
    : "";

  const startDate = (naver?.ok && naver.firstEpisodeDate) || "";
  const endDate = (naver?.ok && naver.lastEpisodeDate) || "";
  const serialPeriod =
    startDate && endDate
      ? `${formatKoreanDate(startDate)} ~ ${formatKoreanDate(endDate)}`
      : startDate
        ? `${formatKoreanDate(startDate)} ~`
        : "";

  const publishDate =
    (ridi?.ok && ridi.publishDate) ||
    (naver?.ok && naver.firstEpisodeDate) ||
    "";

  const ageRating =
    (naver?.ok && naver.ageRating) || (ridi?.ok && ridi.ageRating) || "";

  const evaluationParts = [];
  if (naver?.ok) {
    const bits = [];
    if (naver.score) bits.push(`평점 ${naver.score}`);
    if (naver.downloadCount) bits.push(`열람/다운로드 ${naver.downloadCount}`);
    if (naver.commentCount) bits.push(`댓글 ${naver.commentCount}개`);
    if (bits.length) evaluationParts.push(`네이버 시리즈: ${bits.join(", ")}`);
  }
  if (ridi?.ok) {
    const bits = [];
    if (ridi.score) bits.push(`평점 ${ridi.score}/5`);
    if (ridi.ratingCount) bits.push(`평가 ${ridi.ratingCount}명`);
    if (ridi.reviewCount) bits.push(`리뷰 ${ridi.reviewCount}개`);
    if (bits.length) evaluationParts.push(`리디북스: ${bits.join(", ")}`);
  }

  const tagSet = new Set();
  for (const t of [...(naver?.tags || []), ...(ridi?.tags || [])]) {
    const clean = String(t).replace(/^#+/, "").trim();
    if (clean) tagSet.add(clean);
  }

  const ids = {
    naver: naver?.ok ? naver.id : "",
    ridi: ridi?.ok ? ridi.id : "",
    munpia: munpia?.ok ? munpia.id : "",
  };

  const record = {
    key: "",
    fetchedAt: new Date().toISOString(),
    query: query || "",
    ids,
    title,
    ratingText: ratingParts.join(" / "),
    ratingRaw: naver?.score || (ridi?.score ? String(Number(ridi.score) * 2) : ""),
    calibreRating,
    author,
    genre,
    publisher,
    platforms: platforms.join(", "),
    platformLinks,
    episodeCount: epNum,
    episodeStatus: epStatus,
    episodeDisplay,
    freeEpisodes: (naver?.ok && naver.freeEpisodes) || "",
    serialStartDate: startDate,
    serialEndDate: endDate,
    serialPeriod,
    publishDate,
    ageRating,
    evaluation: evaluationParts.join(" | "),
    synopsis: (naver?.ok && naver.synopsis) || (ridi?.ok && ridi.synopsis) || "",
    characters: "",
    critique: "",
    coverUrls,
    coverLocalPath: "",
    tags: [...tagSet],
    verification,
    duplicates: [],
    candidates: candidates || { naver: [], ridi: [] },
    rawSources: {
      naver: naver || null,
      ridi: ridi || null,
      munpia: munpia || null,
    },
  };

  record.key = makeItemKey(record);
  return record;
}

export async function runFetch({
  query = "",
  naverUrl = "",
  ridiUrl = "",
  munpiaUrl = "",
  downloadCover = false,
  save = false,
}) {
  const detected = detectPlatformFromQuery(query);
  let naverId = extractNaverId(naverUrl) || (detected.platform === "naver" ? detected.id : "");
  let ridiId = extractRidiId(ridiUrl) || (detected.platform === "ridi" ? detected.id : "");
  let munpiaId = extractMunpiaId(munpiaUrl) || (detected.platform === "munpia" ? detected.id : "");

  const candidates = { naver: [], ridi: [] };
  let matchedRidiSearchBook = null;

  if (!naverId && !ridiId && !munpiaId && query.trim()) {
    const [ns, rs] = await Promise.all([
      searchNaver(query.trim()).catch(() => ({ candidates: [] })),
      searchRidi(query.trim()).catch(() => ({ candidates: [] })),
    ]);
    candidates.naver = ns.candidates || [];
    candidates.ridi = rs.candidates || [];

    const exactNaver = pickExactCandidate(candidates.naver, query.trim());
    const exactRidi = pickExactCandidate(candidates.ridi, query.trim());
    if (exactNaver) naverId = exactNaver.id;
    if (exactRidi) ridiId = exactRidi.id;
  }

  const tasks = [];
  let naver = null;
  let ridi = null;
  let munpia = null;

  if (naverId) {
    tasks.push(
      fetchNaverDetail(naverId).then((r) => {
        naver = r;
      })
    );
  }
  if (ridiId) {
    tasks.push(
      fetchRidiDetail(ridiId, matchedRidiSearchBook).then((r) => {
        ridi = r;
      })
    );
  }
  if (munpiaId) {
    tasks.push(
      verifyMunpiaUrl(munpiaId).then((r) => {
        munpia = r;
      })
    );
  }
  await Promise.all(tasks);

  // If we fetched Naver by URL/ID and didn't specify Ridi URL, try exact-title match on Ridi
  if (naver?.ok && !ridiId && !ridiUrl) {
    const rs = await searchRidi(naver.title).catch(() => ({ candidates: [] }));
    candidates.ridi = rs.candidates || [];
    const exactRidi = candidates.ridi.find(
      (c) =>
        normalizeText(c.title) === normalizeText(naver.title) &&
        (!naver.author || !c.author || normalizeText(c.author) === normalizeText(naver.author))
    );
    if (exactRidi) {
      ridi = await fetchRidiDetail(exactRidi.id);
    }
  }

  const record = buildRecord({ query, naver, ridi, munpia, candidates });

  const history = loadHistory();
  record.duplicates = checkDuplicate(record, history);

  if (downloadCover && record.coverUrls.length > 0 && record.title) {
    const dl = await downloadCoverImage(record.coverUrls[0].url, record.key);
    if (dl.ok) record.coverLocalPath = dl.path;
  }

  if (save && record.title) {
    fs.mkdirSync(ITEMS_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(ITEMS_DIR, `${record.key}.json`),
      JSON.stringify(record, null, 2),
      "utf8"
    );

    // Keep summary entry in history.json (avoid bloating history with rawSources)
    const existing = history.find((h) => h.key === record.key);
    const summary = {
      key: record.key,
      title: record.title,
      author: record.author,
      publisher: record.publisher,
      genre: record.genre,
      episodeDisplay: record.episodeDisplay,
      episodeStatus: record.episodeStatus,
      ratingText: record.ratingText,
      calibreRating: record.calibreRating,
      publishDate: record.publishDate,
      ageRating: record.ageRating,
      ids: record.ids,
      platforms: record.platforms,
      coverUrl: record.coverUrls[0]?.url || "",
      coverLocalPath: record.coverLocalPath,
      fetchedAt: record.fetchedAt,
      characters: existing?.characters || "",
      critique: existing?.critique || "",
    };
    const nextHistory = [summary, ...history.filter((h) => h.key !== record.key)];
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(HISTORY_PATH, JSON.stringify(nextHistory, null, 2), "utf8");
  }

  return record;
}

export async function runSearchOnly(query) {
  const [ns, rs] = await Promise.all([
    searchNaver(query).catch(() => ({ candidates: [] })),
    searchRidi(query).catch(() => ({ candidates: [] })),
  ]);
  return {
    query,
    naver: ns.candidates || [],
    ridi: rs.candidates || [],
  };
}

function parseCliArgs(argv) {
  const args = {
    query: "",
    naverUrl: "",
    ridiUrl: "",
    munpiaUrl: "",
    downloadCover: false,
    save: false,
    searchOnly: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--query") args.query = argv[++i] || "";
    else if (k === "--naver-url") args.naverUrl = argv[++i] || "";
    else if (k === "--ridi-url") args.ridiUrl = argv[++i] || "";
    else if (k === "--munpia-url") args.munpiaUrl = argv[++i] || "";
    else if (k === "--download-cover") args.downloadCover = true;
    else if (k === "--save") args.save = true;
    else if (k === "--search-only") args.searchOnly = true;
  }
  return args;
}

if (path.resolve(process.argv[1] || "") === __filename) {
  const args = parseCliArgs(process.argv);
  if (!args.query && !args.naverUrl && !args.ridiUrl && !args.munpiaUrl) {
    console.error("Usage: node scripts/fetch-meta.mjs --query <title or url> [--naver-url ...] [--ridi-url ...] [--munpia-url ...] [--save] [--download-cover] [--search-only]");
    process.exit(1);
  }
  const result = args.searchOnly
    ? await runSearchOnly(args.query)
    : await runFetch(args);
  console.log(JSON.stringify(result, null, 2));
}
