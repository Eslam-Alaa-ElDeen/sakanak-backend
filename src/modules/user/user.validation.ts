import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";
import { LanguageEnum, LogoutTypeEnum, RoleEnum, UniversityEnum } from "../../common/utils/index.js";

export const logoutSchema = {
    body: zod.object({
        actions: zod.enum(LogoutTypeEnum).optional().default(LogoutTypeEnum.ONE),
    }).strict(),
};

export const updateProfileSchema = {
    body: zod.object({
        fullName: generalRules.fullName.optional(),
        phone: generalRules.phone.optional(),
        gender: generalRules.gender.optional(),
        language: zod.enum(LanguageEnum).optional(),
        university: zod.enum(UniversityEnum).optional(),
        faculty: zod.string().trim().min(2).max(80).optional(),
        studentId: zod.string().trim().min(3).max(40).optional(),
        emergencyContact: zod.object({
            name: zod.string().trim().min(2).max(80),
            relation: zod.string().trim().min(2).max(40),
            phone: generalRules.phone,
        }).optional(),
    }).strict().refine(
        (value) => Object.values(value).some((item) => item !== undefined),
        "At least one profile field is required."
    ),
};

export const switchRoleSchema = {
    body: zod.object({
        role: zod.enum([RoleEnum.student, RoleEnum.owner]),
    }).strict(),
};

export const verifyUserSchema = {
    params: zod.object({
        userId: generalRules.id,
    }),
    body: zod.object({
        verified: zod.boolean(),
    }).strict(),
};

export const imageSchema = {
    params: zod.object({
        path: zod.union([
            zod.string().min(1, "Image path is required."),
            zod.array(zod.string().min(1)).min(1, "Image path is required."),
        ]),
    }),
};
