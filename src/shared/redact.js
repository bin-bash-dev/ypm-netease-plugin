const SECRET_PAIR = /\b(MUSIC_U|MUSIC_A|__csrf|NMTID|token|password|passwd|pwd|authorization|cookie)(\s*[=:]\s*)([^;\s,]+)/gi;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?<!\d)1[3-9]\d{9}(?!\d)/g;

export function redactSecrets(value, limit = 180) {
  let text = String(value ?? "")
    .replace(SECRET_PAIR, "$1$2[REDACTED]")
    .replace(EMAIL, "[redacted-email]")
    .replace(PHONE, "[redacted-phone]");
  if (text.length > limit) text = text.slice(0, limit);
  return text;
}
