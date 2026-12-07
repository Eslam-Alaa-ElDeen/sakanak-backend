
import { GenderEnum, RoleEnum } from "./enum/user.enum.js";
import { z } from "zod";
import { Types } from "mongoose";
import { isEgyptPhone, normalizePhone } from "./phone.js";

export const generalRules = {
    email: z
        .string()
        .trim()
        .toLowerCase()
        .max(254, "Email cannot exceed 254 characters.")
        .email("Enter a valid email address."),

    password: z
        .string()
        .min(8, "Password must be at least 8 characters long.")
        .max(128, "Password cannot exceed 128 characters.")
        .regex(
                /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/,
                "Password must contain uppercase, lowercase, number, and special character"
            ),

    phone: z
        .string()
        .trim()
        .refine(isEgyptPhone, "Enter a valid Egyptian phone number.")
        .transform(normalizePhone),

    gender: z.enum(GenderEnum),

    role: z.enum(RoleEnum),

    fullName: z
        .string()
        .trim()
        .min(3, "Full name must be at least 3 characters long.")
        .max(80, "Full name cannot exceed 80 characters."),

    id: z
        .string()
        .min(1, "ID is required.")
        .refine((value) => Types.ObjectId.isValid(value), {
            message: "Enter a valid ID.",
        }),

    otp: z
        .string()
        .length(6, "otp length must be 6")
        .regex(/^\d{6}$/, "otp must be digits only"),

    page: z
        .string()
        .regex(/^\d+$/, "Page must be a positive integer.")
        .transform(Number)
        .refine((value) => value >= 1, "Page must be at least 1."),

    limit: z
        .string()
        .regex(/^\d+$/, "Limit must be a positive integer.")
        .transform(Number)
        .refine((value) => value >= 1 && value <= 50, "Limit must be between 1 and 50."),
};
