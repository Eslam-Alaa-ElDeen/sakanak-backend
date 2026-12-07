import { resolve } from "node:path";
import { config } from "dotenv";

export const NODE_ENV: string = process.env.NODE_ENV ?? "development";

config({ path: resolve(`./src/config/.env.${NODE_ENV}`) });

const getEnv = (name: string, fallback?: string): string => {
    const value = process.env[name] ?? fallback;
    if (value === undefined || value === "") {
        throw new Error(`missing env variable ${name}`);
    }
    return value;
};

const getNumberEnv = (name: string, fallback?: number): number => {
    const value = Number(getEnv(name, fallback?.toString()));
    if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`env variable ${name} must be a positive number`);
    }
    return value;
};

export const PORT: number = getNumberEnv("PORT", 7000);
export const PROJECT_NAME: string = getEnv("PROJECT_NAME", "SAKANAK");
export const DB_URI: string = getEnv("DB_URI");
export const DB_URI_PROD: string = getEnv("DB_URI_PROD");
export const REDIS_URI: string = getEnv("REDIS_URI");
export const SALT: number = getNumberEnv("SALT", 10);

export const ENCRYPTION_KEY: Buffer = Buffer.from(getEnv("ENCRYPTION_KEY"), "utf-8");
if (ENCRYPTION_KEY.length !== 32) {
    throw new Error("ENCRYPTION_KEY must be exactly 32 bytes");
}

export const ISSUER: string = getEnv("ISSUER", "sakanak");
export const ACCESS_TOKEN_SIGNATURE: string = getEnv("ACCESS_TOKEN_SIGNATURE");
export const ACCESS_TOKEN_EXPIRES_IN: number = getNumberEnv("ACCESS_TOKEN_EXPIRES_IN", 3600);
export const REFRESH_TOKEN_SIGNATURE: string = getEnv("REFRESH_TOKEN_SIGNATURE");
export const REFRESH_TOKEN_EXPIRES_IN: number = getNumberEnv("REFRESH_TOKEN_EXPIRES_IN", 31536000);

export const APP_EMAIL: string = getEnv("APP_EMAIL");
export const APP_PASSWORD: string = getEnv("APP_PASSWORD");

export const ALLOWED_ORIGINS: string[] = getEnv("ALLOWED_ORIGINS", "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim());

export const AWS_REGION: string = getEnv("AWS_REGION", "auto");
export const AWS_BUCKET_NAME: string = getEnv("AWS_BUCKET_NAME");
export const AWS_ACCESS_KEY: string = getEnv("AWS_ACCESS_KEY");
export const AWS_SECRET_ACCESS_KEY: string = getEnv("AWS_SECRET_ACCESS_KEY");
export const R2_ENDPOINT: string = getEnv("R2_ENDPOINT");
