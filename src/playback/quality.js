export const QUALITY_ORDER = Object.freeze([
  "jymaster",
  "dolby",
  "sky",
  "jyeffect",
  "hires",
  "lossless",
  "exhigh",
  "higher",
  "standard",
]);

export const HOST_QUALITY = Object.freeze({
  standard: "standard",
  high: "exhigh",
  lossless: "lossless",
});

export function resolveQuality(preferred, hostQuality) {
  if (QUALITY_ORDER.includes(preferred)) return preferred;
  return HOST_QUALITY[hostQuality] ?? "exhigh";
}

export function fallbackLevels(selected) {
  const index = QUALITY_ORDER.indexOf(selected);
  return index < 0 ? [...QUALITY_ORDER] : QUALITY_ORDER.slice(index);
}

export function isCompleteOffer(offer) {
  if (!offer || typeof offer.url !== "string" || !/^https?:\/\//i.test(offer.url)) return false;
  const trial = offer.freeTrialInfo;
  return trial === undefined || trial === null || trial === "" || trial === "null";
}

export function toAudioStream(offer, requestedLevel, now = Date.now()) {
  const result = {
    url: offer.url.replace(/^http:\/\//i, "https://"),
    type: String(offer.type ?? ""),
    quality: String(offer.level ?? requestedLevel),
    bitRate: Number(offer.br) || 0,
    size: Number(offer.size) || 0,
  };
  const expi = Number(offer.expi);
  if (Number.isFinite(expi) && expi > 0) result.expiresAt = new Date(now + expi * 1000).toISOString();
  for (const key of ["gain", "peak"]) {
    const value = Number(offer[key]);
    if (Number.isFinite(value)) result[key] = value;
  }
  return result;
}
