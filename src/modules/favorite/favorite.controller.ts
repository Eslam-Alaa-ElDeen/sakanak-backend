import express from "express"
import { authentication } from "../../middleware/authentication.middleware.js";
import { authorization } from "../../middleware/authorization.middleware.js";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { Validation } from "../../middleware/validation.middleware.js";
import { RoleEnum, TOKEN_TYPE } from "../../common/utils/index.js";
import favoriteService from "./favorite.service.js";
import { favoriteParamsSchema, listFavoriteSchema } from "./favorite.validation.js";

const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});

router.get(
    "/",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(listFavoriteSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await favoriteService.list(req.query as { page?: number; limit?: number }, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.post(
    "/:propertyId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(favoriteParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await favoriteService.add(req.params.propertyId as string, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.delete(
    "/:propertyId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(favoriteParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await favoriteService.remove(req.params.propertyId as string, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

export default router
