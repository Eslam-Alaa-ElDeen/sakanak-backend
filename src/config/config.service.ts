import { resolve } from "node:path";
import { config } from "dotenv";

export const NODE_ENV: string = process.env.NODE_ENV ?? "development";

console.log({ en: NODE_ENV });

config({ path: resolve(`./src/config/.env.${NODE_ENV}`) });


export const PORT: number = parseInt(process.env.PORT ?? "7000");
export const DB_URI: string = process.env.DB_URI as string;
export const DB_URI_PROD: string = process.env.DB_URI_PROD as string
export const SALT: number = parseInt(process.env.SALT ??"10");

export const ENCRYPTION_KEY: Buffer = Buffer.from(
    process.env.ENCRYPTION_KEY ?? "default_32_byte_encryption_key_here___",
    "utf-8"
);

export const IVLENGTH: number = parseInt(process.env.IVLENGTH ?? "16");

export const ACCESS_TOKEN_SIGNATURE: string = process.env.ACCESS_TOKEN_SIGNATURE as string;
export const ACCESS_TOKEN_EXPIRES_IN: string | number = process.env.ACCESS_TOKEN_EXPIRES_IN as string;

export const REFRESH_TOKEN_SIGNATURE: string = process.env.REFRESH_TOKEN_SIGNATURE as string;
export const REFRESH_TOKEN_EXPIRES_IN: string | number = process.env.REFRESH_TOKEN_EXPIRES_IN as string|number;

export const WEB_CLIENT_ID: string = process.env.WEB_CLIENT_ID as string;
export const REDIS_URI: string = process.env.REDIS_URI as string;

export const APP_PASSWORD: string = process.env.APP_PASSWORD as string;
export const APP_EMAIL: string = process.env.APP_EMAIL as string;
export const BREVO_API_KEY: string = process.env.BREVO_API_KEY as string;
export const PROJECT_NAME: string = process.env.PROJECT_NAME as string;

export const ALLOWED_ORIGINS: string[] = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim())
    : ["*"];


export const AWS_REGION: string = process.env.AWS_REGION as string;
export const AWS_BUCKET_NAME: string = process.env.AWS_BUCKET_NAME as string;
export const AWS_ACCESS_KEY: string = process.env.AWS_ACCESS_KEY as string;
export const AWS_SECRET_ACCESS_KEY: string = process.env.AWS_SECRET_ACCESS_KEY as string;
export const R2_ENDPOINT: string = process.env.R2_ENDPOINT as string;

export const CLOUDINARY_API_KEY: string = process.env.CLOUDINARY_API_KEY as string;
export const CLOUDINARY_API_SECRET: string = process.env.CLOUDINARY_API_SECRET as string;
export const CLOUDINARY_CLOUD_NAME: string = process.env.CLOUDINARY_CLOUD_NAME as string;

