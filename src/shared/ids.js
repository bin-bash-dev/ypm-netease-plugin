import { unavailable } from "./errors.js";

export function resourceId(value, label = "资源") {
  const id = String(value ?? "");
  if (!/^\d+$/.test(id) || /^0+$/.test(id)) {
    throw unavailable(`无效的网易云${label}编号`);
  }
  return id;
}

export function pageOffset(value) {
  const n = Number(value ?? 0);
  if (!Number.isSafeInteger(n) || n < 0) return 0;
  return n;
}
