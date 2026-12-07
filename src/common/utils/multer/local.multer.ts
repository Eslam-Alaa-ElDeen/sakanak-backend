import multer from "multer";
import { fileTypeFromBuffer } from "file-type";
import { LocalFileUploadOptions, ProcessMulterUploadParams } from "../../interface";
import { BadRequestException } from "../../exception/app.exception.js";

export const fileTypeValidation = {
    image: ["image/jpeg", "image/png", "image/gif", "image/jpg", "image/webp"],
} as const;


export const localFileUpload = ({
        maxFileSize = 5 * 1024 * 1024,
    }: LocalFileUploadOptions = {}) => {
    const upload = multer({
        storage: multer.memoryStorage(),
        limits: {
            fileSize: maxFileSize,
        },
    });
    return upload;
};

export const processFile = async ({
        validation = [],
        file,
    }: {
        validation?: readonly string[];
        file: Express.Multer.File;
    }): Promise<void> => {

    if (!file.buffer) {
        throw new BadRequestException("File buffer is missing" );
    }

    const result = await fileTypeFromBuffer(file.buffer);

    if (!result || !validation.includes(result.mime)) {
        throw new BadRequestException("Invalid file format" );
    }
};

export const processMulterUpload = async ({
        req,
        validation = [],
    }: ProcessMulterUploadParams): Promise<void> => {
    if (req.file) {
        await processFile({ validation, file: req.file });
    } else if (Array.isArray(req.files)) {
        for (const file of req.files) {
            await processFile({ validation, file });
        }
    }
};
