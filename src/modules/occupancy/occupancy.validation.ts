import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";

export const occupancyPropertySchema = {
    params: zod.object({
        propertyId: generalRules.id,
    }),
};

export const occupancyBedSchema = {
    params: zod.object({
        bedId: generalRules.id,
    }),
};
