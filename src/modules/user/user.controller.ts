import express from "express"
import { authentication } from "../../middleware/authentication.middleware.js";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { authorization } from "../../middleware/authorization.middleware.js";
import { RoleEnum, TOKEN_TYPE } from "../../common/utils/index.js";
import { uploadMiddleware } from "../../middleware/multer.middleware.js";
import { fileTypeValidation, localFileUpload } from "../../common/utils/multer/local.multer.js";
import { pipeline } from "node:stream/promises"
import { Validation } from "../../middleware/validation.middleware.js";
import {
    imageSchema,
    logoutSchema,
    switchRoleSchema,
    updateProfileSchema,
    verifyUserSchema,
} from "./user.validation.js";
import userService from "./user.service.js";

const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});

router.get(
    "/profile",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner, RoleEnum.admin]),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await userService.profile(req.user!);
            return {
                status: 200,
                message: true,
                data,
            };
        }
    )
);

router.patch(
    "/profile",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner, RoleEnum.admin]),
    Validation(updateProfileSchema),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await userService.updateProfile(req.user!, req.body);
            return {
                status: 200,
                message: true,
                data,
                extra: "Profile updated successfully",
            };
        }
    )
);

router.patch(
    "/switch-role",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner]),
    Validation(switchRoleSchema),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await userService.switchRole(req.body, req.user!);
            return {
                status: 200,
                message: true,
                data,
                extra: `switched to ${data.role} mode`,
            };
        }
    )
);

router.post(
    "/rotate-token",
    authentication(TOKEN_TYPE.refresh),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await userService.rotate(req.payload!, req.user!);
            return {
                status: 200,
                message: true,
                data,
                extra: "token rotated successfully",
            };
        }
    )
);

router.post(
    "/logout",
    authentication(TOKEN_TYPE.access),
    Validation(logoutSchema),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const result = await userService.logout(
                req.user!,
                req.payload!,
                req.body
            );
            return {
                status: 200,
                message: true,
                extra: result,
            };
        }
    )
);

router.patch(
    "/profile-image",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student, RoleEnum.owner, RoleEnum.admin]),
    uploadMiddleware({
        isRequired:true,
        multerMiddleware:localFileUpload({}).single("attachment"),
        validation:fileTypeValidation.image,
    }),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const key=await userService.uploadProfileImage(req.user!,req.file)
            return {
                status: 200,
                message: true,
                data: key
            };
        }
    )
);

router.get(
    "/image/*path",
    // authentication(TOKEN_TYPE.access),
    Validation(imageSchema),
    async(req:express.Request,res:express.Response,next:express.NextFunction)=>{
        const path=req.params.path as string|string[]
        const key=Array.isArray(path)?path.join("/"):path
        const data=await userService.getAsset(key)
        res.set("Cross-Origin-Resource-Policy","cross-origin")
        res.set("Cache-Control","private, max-age=3600")
        if(data.ContentType)
            res.set("Content-Type",data.ContentType)

        return await pipeline(data.Body as NodeJS.ReadableStream, res);
    }
);

router.patch(
    "/verify/:userId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    Validation(verifyUserSchema),
    responseFormatter(
        async (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction
        ) => {
            const data = await userService.verifyUser(req.params as {userId:string}, req.body);
            return {
                status: 200,
                message: true,
                data,
            };
        }
    )
);


export default router
