import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";
import {
    AssistantDocumentTypeEnum,
    GenderPolicyEnum,
    LanguageEnum,
    UniversityEnum
} from "../../common/utils/index.js";

// the student sends the sentence and the filters he selected explicitly
export const searchSchema = {
    body: zod.object({
        query: zod.string().trim().min(2, "Write what you are looking for.").max(300, "The query is too long."),
        type: zod.enum(AssistantDocumentTypeEnum).optional(),
        university: zod.enum(UniversityEnum).optional(),
        maxPrice: zod.number().int().min(100).max(200000).optional(),
        genderPolicy: zod.enum(GenderPolicyEnum).optional(),
        availableOnly: zod.boolean().optional(),
        limit: zod.number().int().min(1).max(10).default(5),
    }).strict(),
};

export const faqParamsSchema = {
    params: zod.object({
        faqId: generalRules.id,
    }),
};

export const createFaqSchema = {
    body: zod.object({
        question: zod.string().trim().min(5).max(300),
        answer: zod.string().trim().min(5).max(2000),
        language: zod.enum(LanguageEnum).default(LanguageEnum.ar),
        isActive: zod.boolean().default(true),
    }).strict(),
};

export const updateFaqSchema = {
    params: faqParamsSchema.params,
    body: zod.object({
        question: zod.string().trim().min(5).max(300).optional(),
        answer: zod.string().trim().min(5).max(2000).optional(),
        language: zod.enum(LanguageEnum).optional(),
        isActive: zod.boolean().optional(),
    }).strict().refine(
        (value) => Object.values(value).some((item) => item !== undefined),
        "At least one field is required."
    ),
};

export const listFaqSchema = {
    query: zod.object({
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict(),
};
