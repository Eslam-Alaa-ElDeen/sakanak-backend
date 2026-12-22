import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";
import {
    AmenityEnum,
    GenderPolicyEnum,
    HouseRuleEnum,
    PropertySortEnum,
    PropertyStatusEnum,
    PropertyTypeEnum,
    UniversityEnum
} from "../../common/utils/index.js";

const numberQuery = zod
    .string()
    .regex(/^\d+$/, "Value must be a positive number.")
    .transform(Number);

// "a,b,c" => ["a","b","c"] and every item is validated by the given schema
const csvQuery = <T extends string>(item: zod.ZodType<T, string>) =>
    zod
        .string()
        .transform((value) => value.split(",").map((part) => part.trim()).filter(Boolean))
        .pipe(zod.array(item).max(10));

const propertyIdParams = zod.object({
    propertyId: generalRules.id,
});

const priceRule = zod.number().int().min(100, "Price is too low.").max(200000, "Price is too high.");

export const createPropertySchema = {
    body: zod.object({
        title: zod.string().trim().min(5, "Title must be at least 5 characters.").max(100),
        type: zod.enum(PropertyTypeEnum),
        price: priceRule,
    }).strict(),
};

export const updatePropertySchema = {
    params: propertyIdParams,
    body: zod.object({
        title: zod.string().trim().min(5).max(100).optional(),
        type: zod.enum(PropertyTypeEnum).optional(),
        price: priceRule.optional(),
        description: zod.string().trim().max(2000).optional(),
        university: zod.enum(UniversityEnum).optional(),
        area: zod.string().trim().min(2).max(60).optional(),
        city: zod.string().trim().min(2).max(60).optional(),
        distanceMinutes: zod.number().int().min(0).max(120).optional(),
        address: zod.string().trim().min(5).max(200).optional(),
        location: zod.object({
            lat: zod.number().min(-90).max(90),
            lng: zod.number().min(-180).max(180),
        }).optional(),
        genderPolicy: zod.enum(GenderPolicyEnum).optional(),
        bathrooms: zod.number().int().min(0).max(10).optional(),
        amenities: zod.array(zod.enum(AmenityEnum)).max(10).optional().transform((arr) => arr && [...new Set(arr)]),
        houseRules: zod.array(zod.enum(HouseRuleEnum)).max(10).optional().transform((arr) => arr && [...new Set(arr)]),
        quietHoursFrom: zod.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm format.").optional(),
    }).strict().refine(
        (value) => Object.values(value).some((item) => item !== undefined),
        "At least one field is required."
    ),
};

export const propertyParamsSchema = {
    params: propertyIdParams,
};

export const addRoomSchema = {
    params: propertyIdParams,
    body: zod.object({
        name: zod.string().trim().min(1).max(40),
        label: zod.string().trim().min(1).max(40).optional(),
        beds: zod.array(zod.object({
            price: priceRule,
            label: zod.string().trim().min(1).max(10).optional(),
        })).min(1, "A room needs at least one bed.").max(6),
    }).strict(),
};

export const roomParamsSchema = {
    params: zod.object({
        propertyId: generalRules.id,
        roomId: generalRules.id,
    }),
};

export const addBedSchema = {
    params: roomParamsSchema.params,
    body: zod.object({
        price: priceRule,
        label: zod.string().trim().min(1).max(10).optional(),
    }).strict(),
};

export const bedParamsSchema = {
    params: zod.object({
        propertyId: generalRules.id,
        bedId: generalRules.id,
    }),
};

export const updateBedSchema = {
    params: bedParamsSchema.params,
    body: zod.object({
        price: priceRule,
    }).strict(),
};

export const deletePhotosSchema = {
    params: propertyIdParams,
    body: zod.object({
        keys: zod.array(zod.string().min(1)).min(1).max(10),
    }).strict(),
};

export const exploreSchema = {
    query: zod.object({
        search: zod.string().trim().max(100).optional(),
        areas: csvQuery(zod.string().trim().min(1).max(60)).optional(),
        university: zod.enum(UniversityEnum).optional(),
        minPrice: numberQuery.optional(),
        maxPrice: numberQuery.optional(),
        bedrooms: numberQuery.optional(),
        capacity: numberQuery.optional(),
        type: zod.enum(PropertyTypeEnum).optional(),
        amenities: csvQuery(zod.enum(AmenityEnum)).optional(),
        sort: zod.enum(PropertySortEnum).default(PropertySortEnum.recommended),
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict().refine(
        (value) => value.minPrice === undefined || value.maxPrice === undefined || value.minPrice <= value.maxPrice,
        { message: "minPrice cannot be greater than maxPrice.", path: ["minPrice"] }
    ),
};

export const homeListSchema = {
    query: zod.object({
        limit: generalRules.limit.optional(),
    }).strict(),
};

export const mineSchema = {
    query: zod.object({
        status: zod.enum([
            PropertyStatusEnum.draft,
            PropertyStatusEnum.underReview,
            PropertyStatusEnum.active,
            PropertyStatusEnum.rejected,
        ]).optional(),
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict(),
};

export const reviewQueueSchema = {
    query: zod.object({
        page: generalRules.page.optional(),
        limit: generalRules.limit.optional(),
    }).strict(),
};

export const reviewSchema = {
    params: propertyIdParams,
    body: zod.object({
        decision: zod.enum(["approve", "reject"]),
        reason: zod.string().trim().min(5).max(500).optional(),
    }).strict().refine(
        (value) => value.decision === "approve" || !!value.reason,
        { message: "A reason is required when rejecting.", path: ["reason"] }
    ),
};

export const adminDeleteSchema = {
    params: propertyIdParams,
    body: zod.object({
        reason: zod.string().trim().min(5).max(300).optional(),
    }).strict().optional(),
};
