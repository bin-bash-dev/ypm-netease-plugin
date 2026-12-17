export class PluginError extends Error {
  constructor(message, { code = "failed", retryable = false, cause } = {}) {
    super(String(message));
    this.name = "PluginError";
    this.code = code;
    this.retryable = retryable;
    this.recoverable = retryable;
    if (cause !== undefined) this.cause = cause;
  }
}

export function pluginError(code, message, { retryable = false, cause } = {}) {
  return new PluginError(message, { code, retryable, cause });
}

export function failed(message, { retryable = false, cause } = {}) {
  return pluginError("failed", message, { retryable, cause });
}

export function unsupported(message) {
  return pluginError("unsupported", message);
}

export function unavailable(message) {
  return pluginError("unavailable", message);
}

export function signInRequired(message = "请先登录网易云音乐") {
  return pluginError("signIn", message);
}
