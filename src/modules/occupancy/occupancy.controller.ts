import express from "express"
import { authentication } from "../../middleware/authentication.middleware.js";
import { authorization } from "../../middleware/authorization.middleware.js";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { Validation } from "../../middleware/validation.middleware.js";
import { RoleEnum, TOKEN_TYPE } from "../../common/utils/index.js";
import occupancyService from "./occupancy.service.js";
import { occupancyBedSchema, occupancyPropertySchema } from "./occupancy.validation.js";

const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});

router.get(
    "/property/:propertyId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(occupancyPropertySchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await occupancyService.getProperty(req.params.propertyId as string, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.get(
    "/property/:propertyId/export",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(occupancyPropertySchema),
    async (req: express.Request, res: express.Response, next: express.NextFunction) => {
        const { fileName, csv } = await occupancyService.exportRoster(req.params.propertyId as string, req.user!);
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
        return res.status(200).send(`﻿${csv}`);
    }
);

router.patch(
    "/beds/:bedId/move-in",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(occupancyBedSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await occupancyService.confirmMoveIn(req.params.bedId as string, req.user!);
            return { status: 200, message: true, data, extra: "move-in confirmed" };
        }
    )
);

router.patch(
    "/beds/:bedId/move-out",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(occupancyBedSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await occupancyService.confirmMoveOut(req.params.bedId as string, req.user!);
            return { status: 200, message: true, data, extra: "move-out confirmed" };
        }
    )
);

export default router
