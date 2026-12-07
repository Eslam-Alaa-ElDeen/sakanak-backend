import express from "express"
import { authentication, authorization } from "../../middleware";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { Validation } from "../../middleware/validation.middleware.js";
import { RoleEnum, TOKEN_TYPE, NotificationFilterEnum } from "../../common/utils/index.js";
import notificationService from "./notification.service.js";
import { listNotificationSchema, notificationParamsSchema } from "./notification.validation.js";

const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});

router.get(
    "/",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner, RoleEnum.admin]),
    Validation(listNotificationSchema),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await notificationService.list(
                req.query as { filter?: NotificationFilterEnum, page?: number, limit?: number },
                req.user!
            )
            return {
                status: 200,
                message: true,
                data
            };
        }
    )
);

router.get(
    "/unread-count",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner, RoleEnum.admin]),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await notificationService.unreadCount(req.user!)
            return {
                status: 200,
                message: true,
                data
            };
        }
    )
);

router.patch(
    "/read-all",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner, RoleEnum.admin]),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await notificationService.markAllRead(req.user!)
            return {
                status: 200,
                message: true,
                data,
                extra: "all notifications marked as read"
            };
        }
    )
);

router.patch(
    "/:notificationId/read",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner, RoleEnum.admin]),
    Validation(notificationParamsSchema),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await notificationService.markRead(req.params.notificationId as string, req.user!)
            return {
                status: 200,
                message: true,
                data
            };
        }
    )
);

export default router
