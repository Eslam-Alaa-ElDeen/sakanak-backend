import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";
import { NotificationFilterEnum } from "../../common/utils/index.js";

export const listNotificationSchema = {
    query: zod.object({
        filter: zod.enum(NotificationFilterEnum).default(NotificationFilterEnum.all),
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict(),
};

export const notificationParamsSchema = {
    params: zod.object({
        notificationId: generalRules.id,
    }),
};
