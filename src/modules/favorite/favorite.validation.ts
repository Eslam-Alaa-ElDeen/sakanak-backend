import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";

export const favoriteParamsSchema = {
    params: zod.object({
        propertyId: generalRules.id,
    }),
};

export const listFavoriteSchema = {
    query: zod.object({
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict(),
};
