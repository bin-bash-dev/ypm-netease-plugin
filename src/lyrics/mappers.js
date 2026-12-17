const PLACEHOLDER = /^(暂无歌词|无歌词|纯音乐|纯音乐，?请欣赏)$/;
const YRC_LINE = /^\[(\d+),(\d+)\](.*)$/;
const WORD_TAG = /\((\d+),(\d+),\d+\)/g;
const LRC_TAG = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/;
const TRANSLATION_TOLERANCE_MS = 800;

export function lyricText(value) {
  if (typeof value === "string") return value;
  return typeof value?.lyric === "string" ? value.lyric : "";
}

function fractionMs(fraction = "") {
  return Number(fraction.padEnd(3, "0").slice(0, 3));
}

export function parseLrc(source) {
  const lines = [];
  for (const raw of String(source || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const tags = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!tags.length) continue;
    const body = line.slice(tags[tags.length - 1].index + tags[tags.length - 1][0].length).trim();
    if (!body) continue;
    for (const tag of tags) {
      const at = Number(tag[1]) * 60000 + Number(tag[2]) * 1000 + fractionMs(tag[3]);
      lines.push({ at, text: body });
    }
  }
  lines.sort((a, b) => a.at - b.at);
  return lines;
}

function matchTranslation(lines, start, end) {
  let best = null;
  let distance = TRANSLATION_TOLERANCE_MS;
  for (const line of lines) {
    const gap = Math.abs(line.at - start);
    if (gap <= distance) {
      distance = gap;
      best = line;
    }
  }
  if (best) return best.text;
  return lines.find((line) => line.at > start && line.at < end)?.text ?? "";
}

export function parseYrc(source, translationLrc = "", romanizationLrc = "") {
  const translations = parseLrc(translationLrc);
  const romanizations = parseLrc(romanizationLrc);
  const lines = [];
  const byStart = new Map();
  for (const raw of String(source || "").split(/\r?\n/)) {
    const text = raw.trim();
    if (!text) continue;
    const match = YRC_LINE.exec(text);
    if (!match) continue;
    const start = Number(match[1]);
    const end = start + Number(match[2]);
    const content = match[3];
    const words = [];
    const tags = [...content.matchAll(WORD_TAG)];
    for (let i = 0; i < tags.length; i += 1) {
      const tag = tags[i];
      const wordStart = Number(tag[1]);
      const wordDuration = Number(tag[2]);
      const from = tag.index + tag[0].length;
      const to = i + 1 < tags.length ? tags[i + 1].index : content.length;
      const wordText = content.slice(from, to);
      if (wordText) words.push({ start: wordStart, end: wordStart + wordDuration, text: wordText });
    }
    const body = words.length ? words.map((word) => word.text).join("") : content.replace(/^(?:\[[^\]]*\]|\(\d+,\d+,\d+\))+/, "");
    if (!body.trim()) continue;
    const existing = byStart.get(start);
    if (existing) {
      existing.text += body;
      existing.end = Math.max(existing.end, end);
      if (words.length) existing.words = [...(existing.words || []), ...words];
      if (!existing.translation) {
        const translated = matchTranslation(translations, start, existing.end);
        if (translated) existing.translation = translated;
      }
      if (!existing.romanization) {
        const romanized = matchTranslation(romanizations, start, existing.end);
        if (romanized) existing.romanization = romanized;
      }
      continue;
    }
    const line = { start, end, text: body };
    const translated = matchTranslation(translations, start, end);
    if (translated) line.translation = translated;
    const romanized = matchTranslation(romanizations, start, end);
    if (romanized) line.romanization = romanized;
    if (words.length) line.words = words;
    byStart.set(start, line);
    lines.push(line);
  }
  lines.sort((a, b) => a.start - b.start);
  return lines.length ? lines : undefined;
}

export function isPlaceholderLyrics(lrc) {
  const text = String(lrc || "").replace(/\[[^\]]*\]/g, "").trim();
  return !text || PLACEHOLDER.test(text);
}

export function mapLyrics(payload = {}) {
  const lrc = lyricText(payload.lrc);
  const translation = lyricText(payload.tlyric);
  const yrc = lyricText(payload.yrc);
  const romanization = lyricText(payload.romalrc) || lyricText(payload.romanization);
  if (payload.nolyric || payload.uncollected || (isPlaceholderLyrics(lrc) && !yrc.trim())) {
    return { lrc: "", translation: "" };
  }
  const lines = parseYrc(yrc, translation, romanization);
  return { lrc, translation, ...(romanization ? { romanization } : {}), ...(lines ? { lines } : {}) };
}
