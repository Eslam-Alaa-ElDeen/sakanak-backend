import * as zod from "zod";
import { generalRules } from "../../common/utils/generalRules.js";
import { RoleEnum } from "../../common/utils/index.js";


export const signupSchema={
    body:zod.object({
        role:zod.enum([RoleEnum.student,RoleEnum.owner]),
        fullName:generalRules.fullName,
        email:generalRules.email,
        phone:generalRules.phone,
        password:generalRules.password,
    })
}

export const confirmOtpSchema={
    body:zod.object({
        email:generalRules.email,
        otp:generalRules.otp,
    })
}
export const loginSchema={
    body:zod.object({
        identifier:zod.string().trim().min(3).max(254),
        password:zod.string().min(1).max(128),
        FCM:zod.string().optional(),
    })
}
export const resendOtpSchema={
    body:zod.object({
        email:generalRules.email,
    })
}
export const forgetPasswordSendOtpSchema={
    body:zod.object({
        email:generalRules.email,
    })
}
export const updatePasswordVerifyOtpSchema={
    body:zod.object({
        email:generalRules.email,
        otp:generalRules.otp,
        newPassword:generalRules.password
    })
}
