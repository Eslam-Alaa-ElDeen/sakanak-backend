import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";
import { BookingFilterEnum } from "../../common/utils/index.js";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

const startOfToday = (): Date => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
};

const moveInDateRule = zod.coerce.date().refine(
    (date) => date.getTime() >= startOfToday().getTime(),
    "Move-in date cannot be in the past."
).refine(
    (date) => date.getTime() <= startOfToday().getTime() + 365 * DAY_IN_MS,
    "Move-in date cannot be more than one year ahead."
);

const durationRule = zod.literal([3, 6, 9, 12]);

export const createBookingSchema = {
    body: zod.object({
        bedId: generalRules.id,
        moveInDate: moveInDateRule,
        durationMonths: durationRule,
    }).strict(),
};

export const createWholePropertyBookingSchema = {
    body: zod.object({
        propertyId: generalRules.id,
        moveInDate: moveInDateRule,
        durationMonths: durationRule,
    }).strict(),
};

export const listMyBookingsSchema = {
    query: zod.object({
        status: zod.enum(BookingFilterEnum).optional(),
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict(),
};

export const listRequestsSchema = {
    query: zod.object({
        status: zod.enum([
            BookingFilterEnum.pending,
            BookingFilterEnum.approved,
            BookingFilterEnum.rejected,
        ]).optional(),
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict(),
};

export const bookingParamsSchema = {
    params: zod.object({
        bookingId: generalRules.id,
    }),
};

export const rejectBookingSchema = {
    params: bookingParamsSchema.params,
    body: zod.object({
        reason: zod.string().trim().min(3).max(300).optional(),
    }).strict(),
};
