import {
    DeleteObjectCommand,
    DeleteObjectCommandOutput,
    DeleteObjectsCommand,
    DeleteObjectsCommandOutput,
    GetObjectCommand,
    GetObjectCommandOutput,
    ListObjectsV2Command,
    ListObjectsV2CommandOutput,
    ObjectCannedACL,
    PutObjectCommand,
    S3Client,
    } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import {
    AWS_ACCESS_KEY,
    AWS_BUCKET_NAME,
    AWS_REGION,
    AWS_SECRET_ACCESS_KEY,
    R2_ENDPOINT,
} from "../../config/config.service.js";
import { BadRequestException } from "../exception/app.exception.js";

export class CloudService {
    private readonly cloudClient: S3Client;
    private readonly basePrefix = "sakanak";

    constructor() {
        this.cloudClient = new S3Client({
            region: AWS_REGION,
            endpoint:R2_ENDPOINT,
            credentials: {
                accessKeyId: AWS_ACCESS_KEY,
                secretAccessKey: AWS_SECRET_ACCESS_KEY,
            },
        });
    }

    get prefix(): string {
        return this.basePrefix;
    }

    private buildKey(path: string, fileName: string): string {
        const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
        return `${this.basePrefix}/${path}/${randomUUID()}__${safeName}`;
    }

    async uploadAsset({
        Bucket = AWS_BUCKET_NAME,
        ACL = ObjectCannedACL.private,
        file,
        path = "general",
    }: {
        Bucket?: string;
        ACL?: ObjectCannedACL;
        file: Express.Multer.File;
        path?: string;
    }): Promise<string> {
        const key = this.buildKey(path, file.originalname);
        const command = new PutObjectCommand({
            Bucket,
            Key: key,
            Body: file.buffer,
            ACL,
            ContentType: file.mimetype,
        });

        await this.cloudClient.send(command);
        return key;
    }

    // uploads one by one so we know exactly what to clean up if one of them fails
    async uploadAssets({
        Bucket = AWS_BUCKET_NAME,
        ACL = ObjectCannedACL.private,
        files,
        path = "general",
    }: {
        Bucket?: string;
        ACL?: ObjectCannedACL;
        files: Express.Multer.File[];
        path?: string;
    }): Promise<string[]> {
        const keys: string[] = [];
        try {
            for (const file of files) {
                keys.push(await this.uploadAsset({ Bucket, ACL, file, path }));
            }
        } catch (error) {
            if (keys.length) {
                await this.deleteAssets({ Bucket, Keys: keys }).catch(() => null);
            }
            throw error;
        }
        return keys;
    }

    async getAsset({
        Bucket = AWS_BUCKET_NAME,
        Key,
    }: {
        Bucket?: string;
        Key: string;
    }): Promise<GetObjectCommandOutput> {
        const command = new GetObjectCommand({ Bucket, Key });
        return await this.cloudClient.send(command);
    }

    async listFolderDirs({
        Bucket = AWS_BUCKET_NAME,
        Prefix,
    }: {
        Bucket?: string;
        Prefix: string;
    }): Promise<ListObjectsV2CommandOutput> {
        const command = new ListObjectsV2Command({
            Bucket,
            Prefix: `${this.basePrefix}/${Prefix}`,
        });
        return await this.cloudClient.send(command);
    }

    async deleteAsset({
        Bucket = AWS_BUCKET_NAME,
        Key,
    }: {
        Bucket?: string;
        Key: string;
    }): Promise<DeleteObjectCommandOutput> {
        const command = new DeleteObjectCommand({ Bucket, Key });
        return await this.cloudClient.send(command);
    }

    async deleteAssets({
        Bucket = AWS_BUCKET_NAME,
        Keys,
    }: {
        Bucket?: string;
        Keys: string[];
    }): Promise<DeleteObjectsCommandOutput> {
        if (Keys.length === 0) {
            throw new BadRequestException("No keys provided for deletion");
        }

        const command = new DeleteObjectsCommand({
            Bucket,
            Delete: {
                Objects: Keys.map((Key) => ({ Key })),
                Quiet: false,
            },
        });
        return await this.cloudClient.send(command);
    }

    async deleteFolderByPrefix({
        Bucket = AWS_BUCKET_NAME,
        Prefix,
    }: {
        Bucket?: string;
        Prefix: string;
    }): Promise<void> {
        const listResponse = await this.listFolderDirs({ Bucket, Prefix });
        const keys =
            listResponse.Contents?.map((obj) => obj.Key).filter((k): k is string => Boolean(k)) ?? [];

        for (let i = 0; i < keys.length; i += 1000) {
            await this.deleteAssets({ Bucket, Keys: keys.slice(i, i + 1000) });
        }
    }
}

export const cloudInstance = new CloudService();
