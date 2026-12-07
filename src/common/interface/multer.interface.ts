import { Request, RequestHandler } from "express";

export interface LocalFileUploadOptions {
    maxFileSize?: number;
}

export interface ProcessMulterUploadParams {
    req: Request;
    validation?: readonly string[];
}

export interface UploadOptions {
    isRequired?: boolean | undefined;
    multerMiddleware: RequestHandler;
    validation?: readonly string[] | undefined;
}
