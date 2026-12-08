import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";
import { UniversityEnum } from "../../common/utils/index.js";

export const createGroupSchema = {
    body: zod.object({
        name: zod.string().trim().min(4, "Group name is too short.").max(80),
        university: zod.enum(UniversityEnum),
        area: zod.string().trim().min(2).max(60),
        description: zod.string().trim().max(500).optional(),
        rentPerPerson: zod.number().int().min(300, "Rent is too low.").max(100000),
        maxMembers: zod.number().int().min(2, "A group needs 2 to 8 members.").max(8, "A group needs 2 to 8 members."),
    }).strict(),
};

export const listGroupsSchema = {
    query: zod.object({
        search: zod.string().trim().max(100).optional(),
        university: zod.enum(UniversityEnum).optional(),
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict(),
};

export const groupParamsSchema = {
    params: zod.object({
        groupId: generalRules.id,
    }),
};

export const requestParamsSchema = {
    params: zod.object({
        groupId: generalRules.id,
        userId: generalRules.id,
    }),
};
