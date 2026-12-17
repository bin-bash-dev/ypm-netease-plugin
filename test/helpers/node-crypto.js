import { createCipheriv, createDecipheriv, createHash } from "node:crypto";

export const nodeCrypto = {
  md5(text) {
    return createHash("md5").update(String(text), "utf8").digest("hex");
  },
  aesEcbEncrypt(key, text) {
    const cipher = createCipheriv("aes-128-ecb", Buffer.from(String(key), "utf8"), null);
    cipher.setAutoPadding(true);
    return Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]).toString("hex");
  },
};

export function decryptEapi(params) {
  const decipher = createDecipheriv("aes-128-ecb", Buffer.from("e82ckenh8dichen8", "utf8"), null);
  decipher.setAutoPadding(true);
  return Buffer.concat([decipher.update(Buffer.from(params, "hex")), decipher.final()]).toString("utf8");
}
