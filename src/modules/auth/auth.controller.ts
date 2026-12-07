import express, { NextFunction, Response ,Request} from "express";
import  AuthService  from "./auth.service";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { Validation } from "../../middleware/validation.middleware.js";
import { confirmOtpSchema, forgetPasswordSendOtpSchema, loginSchema, resendOtpSchema, signupSchema, updatePasswordVerifyOtpSchema } from "./auth.validation.js";
const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});


router.post("/signup",
    Validation(signupSchema),
    responseFormatter(
        async(
            req:express.Request,
            res:express.Response,
            next:express.NextFunction
    )=>{
        const data=await AuthService.signup(req.body)
        return {status:201,message:true,data,extra:"user signup successfully, check your email for the OTP"}
    }
))

router.patch("/confirm_otp",
    Validation(confirmOtpSchema),
    responseFormatter(
        async (req:Request, res:Response, next:NextFunction) => {
            await AuthService.confirmEmail(req.body)
            return {status:200,message:true,extra:"email confirmed successfully"}
    })
)

router.post("/resend_otp",
    Validation(resendOtpSchema),
    responseFormatter(
        async (req:Request, res:Response, next:NextFunction) => {
            await AuthService.resendOTP(req.body)
            return {status:200,message:true,extra:"otp sent successfully"}
    })
)


router.post("/login",
    Validation(loginSchema),
    responseFormatter(
        async(
            req:express.Request,
            res:express.Response,
            next:express.NextFunction
    )=>{
        const data=await AuthService.login(req.body)
        return {status:200,message:true,data,extra:"user logged in successfully"}
    }
))

router.post(
    "/forget_password_send_otp",
    Validation(forgetPasswordSendOtpSchema),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            await AuthService.forgetPasswordSendOTP(req.body);
            return {
                status: 200,
                message: true,
                extra: "if the email is registered, an otp was sent",
            };
        }
    )
);

router.patch(
    "/update_password",
    Validation(updatePasswordVerifyOtpSchema),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            await AuthService.updatePasswordVerifyOTP(req.body);
            return {
                status: 200,
                message: true,
                extra: "password updated successfully",
            };
        }
    )
);


export default router;
