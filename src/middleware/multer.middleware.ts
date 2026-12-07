import type { NextFunction, Request, RequestHandler, Response } from "express";
import { processMulterUpload } from "../common/utils/multer/local.multer.js";
import { UploadOptions } from "../common/interface";
import { BadRequestException } from "../common/exception/app.exception.js";

export const uploadMiddleware = ({
        isRequired = false,
        multerMiddleware,
        validation = [],
    }: UploadOptions): RequestHandler => {
    return (req: Request, res: Response, next: NextFunction) => {
        multerMiddleware(req, res, async (error: unknown) => {
            try {
                if (error) {
                    return next(
                        new BadRequestException(error instanceof Error ? error.message : "upload failed")
                    );
                }

                const hasFiles =
                    req.file ||
                    (Array.isArray(req.files) && req.files.length > 0);

                if (isRequired && !hasFiles) {
                    return next(new BadRequestException("file is required"));
                }

                await processMulterUpload({ req, validation });
                next();
            } catch (err) {
                next(err);
            }
        });
    };
};
