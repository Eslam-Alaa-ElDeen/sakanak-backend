import express from "express"
import { authentication } from "../../middleware/authentication.middleware.js";
import { authorization } from "../../middleware/authorization.middleware.js";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { Validation } from "../../middleware/validation.middleware.js";
import { uploadMiddleware } from "../../middleware/multer.middleware.js";
import { fileTypeValidation, localFileUpload } from "../../common/utils/multer/local.multer.js";
import { RoleEnum, TOKEN_TYPE } from "../../common/utils/index.js";
import propertyService from "./property.service.js";
import {
    addBedSchema,
    addRoomSchema,
    adminDeleteSchema,
    bedParamsSchema,
    createPropertySchema,
    deletePhotosSchema,
    exploreSchema,
    homeListSchema,
    mineSchema,
    propertyParamsSchema,
    reviewQueueSchema,
    reviewSchema,
    roomParamsSchema,
    updateBedSchema,
    updatePropertySchema,
} from "./property.validation.js";

const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});

// ---------- fixed paths first, so they are not taken as :propertyId ----------

router.get(
    "/explore",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(exploreSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.explore(req.query as any, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.get(
    "/recommended",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(homeListSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.recommended(req.query as { limit?: number }, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.get(
    "/recent",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(homeListSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.recent(req.query as { limit?: number }, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.get(
    "/mine",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(mineSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.mine(req.query as any, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.get(
    "/dashboard",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.dashboard(req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.get(
    "/review-queue",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    Validation(reviewQueueSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.reviewQueue(req.query as { page?: number; limit?: number });
            return { status: 200, message: true, data };
        }
    )
);

// admin: delete the property for good with its rooms, beds, photos and favorites (live bookings are cancelled)
router.delete(
    "/admin/:propertyId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    Validation(adminDeleteSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.adminRemove(req.params.propertyId as string, req.body ?? {});
            return { status: 200, message: true, data, extra: "property and all its rooms and beds deleted" };
        }
    )
);

router.post(
    "/",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(createPropertySchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.create(req.body, req.user!);
            return { status: 201, message: true, data, extra: "property saved as draft" };
        }
    )
);

// ---------- one property ----------

router.get(
    "/:propertyId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner, RoleEnum.admin]),
    Validation(propertyParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.details(req.params.propertyId as string, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.patch(
    "/:propertyId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(updatePropertySchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.update(req.params.propertyId as string, req.body, req.user!);
            return { status: 200, message: true, data, extra: "property updated successfully" };
        }
    )
);

router.delete(
    "/:propertyId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(propertyParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            await propertyService.remove(req.params.propertyId as string, req.user!);
            return { status: 200, message: true, extra: "property deleted successfully" };
        }
    )
);

router.patch(
    "/:propertyId/submit",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(propertyParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.submit(req.params.propertyId as string, req.user!);
            return { status: 200, message: true, data, extra: "property submitted for review" };
        }
    )
);

router.patch(
    "/:propertyId/review",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    Validation(reviewSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.review(req.params.propertyId as string, req.body);
            return { status: 200, message: true, data };
        }
    )
);

// ---------- rooms & beds ----------

router.post(
    "/:propertyId/rooms",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(addRoomSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.addRoom(req.params.propertyId as string, req.body, req.user!);
            return { status: 201, message: true, data };
        }
    )
);

router.delete(
    "/:propertyId/rooms/:roomId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(roomParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            await propertyService.deleteRoom(req.params.propertyId as string, req.params.roomId as string, req.user!);
            return { status: 200, message: true, extra: "room deleted successfully" };
        }
    )
);

router.post(
    "/:propertyId/rooms/:roomId/beds",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(addBedSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.addBed(
                req.params.propertyId as string,
                req.params.roomId as string,
                req.body,
                req.user!
            );
            return { status: 201, message: true, data };
        }
    )
);

router.patch(
    "/:propertyId/beds/:bedId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(updateBedSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.updateBed(
                req.params.propertyId as string,
                req.params.bedId as string,
                req.body,
                req.user!
            );
            return { status: 200, message: true, data };
        }
    )
);

router.delete(
    "/:propertyId/beds/:bedId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(bedParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            await propertyService.deleteBed(req.params.propertyId as string, req.params.bedId as string, req.user!);
            return { status: 200, message: true, extra: "bed deleted successfully" };
        }
    )
);

// ---------- photos ----------

router.post(
    "/:propertyId/photos",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(propertyParamsSchema),
    uploadMiddleware({
        isRequired: true,
        multerMiddleware: localFileUpload({}).array("attachment", 10),
        validation: fileTypeValidation.image,
    }),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.uploadPhotos(
                req.params.propertyId as string,
                req.files as Express.Multer.File[] | undefined,
                req.user!
            );
            return { status: 201, message: true, data };
        }
    )
);

router.delete(
    "/:propertyId/photos",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(deletePhotosSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await propertyService.deletePhotos(req.params.propertyId as string, req.body, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

export default router
