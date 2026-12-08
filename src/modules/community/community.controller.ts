import express from "express"
import { authentication } from "../../middleware/authentication.middleware.js";
import { authorization } from "../../middleware/authorization.middleware.js";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { Validation } from "../../middleware/validation.middleware.js";
import { RoleEnum, TOKEN_TYPE, UniversityEnum } from "../../common/utils/index.js";
import communityService from "./community.service.js";
import {
    createGroupSchema,
    groupParamsSchema,
    listGroupsSchema,
    requestParamsSchema
} from "./community.validation.js";

const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});

// the community is for students only
router.get(
    "/",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(listGroupsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await communityService.list(
                req.query as { search?: string; university?: UniversityEnum; page?: number; limit?: number },
                req.user!
            );
            return { status: 200, message: true, data };
        }
    )
);

router.post(
    "/",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(createGroupSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await communityService.create(req.body, req.user!);
            return { status: 201, message: true, data, extra: "group created" };
        }
    )
);

router.get(
    "/:groupId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(groupParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await communityService.get(req.params.groupId as string, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.post(
    "/:groupId/join",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(groupParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await communityService.join(req.params.groupId as string, req.user!);
            return { status: 200, message: true, data, extra: "request sent to the group creator" };
        }
    )
);

router.patch(
    "/:groupId/requests/:userId/accept",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(requestParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await communityService.accept(req.params.groupId as string, req.params.userId as string, req.user!);
            return { status: 200, message: true, data, extra: "member accepted" };
        }
    )
);

router.patch(
    "/:groupId/requests/:userId/decline",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(requestParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await communityService.decline(req.params.groupId as string, req.params.userId as string, req.user!);
            return { status: 200, message: true, data, extra: "request declined" };
        }
    )
);

router.delete(
    "/:groupId/membership",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(groupParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await communityService.leave(req.params.groupId as string, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.delete(
    "/:groupId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(groupParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await communityService.remove(req.params.groupId as string, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

export default router
