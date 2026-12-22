import express from "express"
import { authentication } from "../../middleware/authentication.middleware.js";
import { authorization } from "../../middleware/authorization.middleware.js";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { Validation } from "../../middleware/validation.middleware.js";
import { BookingFilterEnum, RoleEnum, TOKEN_TYPE } from "../../common/utils/index.js";
import bookingService from "./booking.service.js";
import {
    bookingParamsSchema,
    createBookingSchema,
    createWholePropertyBookingSchema,
    listMyBookingsSchema,
    listRequestsSchema,
    rejectBookingSchema,
} from "./booking.validation.js";

const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});

type ListQuery = { status?: BookingFilterEnum; page?: number; limit?: number };

router.post(
    "/",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(createBookingSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await bookingService.create(req.body, req.user!);
            return { status: 201, message: true, data, extra: "booking request sent to the owner" };
        }
    )
);

// one request for every bed of the property (allowed only while none of its beds is booked)
router.post(
    "/whole-property",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(createWholePropertyBookingSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await bookingService.createWholeProperty(req.body, req.user!);
            return { status: 201, message: true, data, extra: "whole property booking request sent to the owner" };
        }
    )
);

router.get(
    "/mine",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(listMyBookingsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await bookingService.listMine(req.query as ListQuery, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.get(
    "/requests",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(listRequestsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await bookingService.listRequests(req.query as ListQuery, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

router.patch(
    "/:bookingId/approve",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(bookingParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await bookingService.approve(req.params.bookingId as string, req.user!);
            return { status: 200, message: true, data, extra: "booking approved, confirm the move-in from the occupancy page" };
        }
    )
);

router.patch(
    "/:bookingId/reject",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.owner]),
    Validation(rejectBookingSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await bookingService.reject(req.params.bookingId as string, req.body, req.user!);
            return { status: 200, message: true, data, extra: "booking rejected" };
        }
    )
);

router.patch(
    "/:bookingId/cancel",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    Validation(bookingParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await bookingService.cancel(req.params.bookingId as string, req.user!);
            return { status: 200, message: true, data, extra: "booking cancelled" };
        }
    )
);

export default router
