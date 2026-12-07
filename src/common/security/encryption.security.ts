import crypto from "node:crypto";
import { ENCRYPTION_KEY } from "../../config/config.service.js";
import { BadRequestException } from "../exception/app.exception.js";

const IV_LENGTH = 12;

export const Encrypt = async (plaintext:string): Promise<string>=> {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf-8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
};

export const Decrypt = async (cipherText:string): Promise<string>=> {
  const [ivHex, tagHex, encryptedHex] = cipherText.split(":");
  if (!ivHex || !tagHex || !encryptedHex) {
    throw new BadRequestException("invalid cipher text");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", ENCRYPTION_KEY, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(encryptedHex, "hex")), decipher.final()]);
  return decrypted.toString("utf-8");
};
