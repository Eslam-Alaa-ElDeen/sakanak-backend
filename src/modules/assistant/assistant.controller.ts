import express from "express"
import { rateLimit } from "express-rate-limit"
import { authentication } from "../../middleware/authentication.middleware.js";
import { authorization } from "../../middleware/authorization.middleware.js";
import { responseFormatter } from "../../middleware/response.middleware.js";
import { Validation } from "../../middleware/validation.middleware.js";
import { RoleEnum, TOKEN_TYPE } from "../../common/utils/index.js";
import assistantService, { ISearchBody } from "./assistant.service.js";
import {
    createFaqSchema,
    faqParamsSchema,
    listFaqSchema,
    searchSchema,
    updateFaqSchema
} from "./assistant.validation.js";

const Router=express.Router;

const router=Router({
    strict:true,
    mergeParams:true,
    caseSensitive:true
});

// every search calls an external service, so it has its own limit per student (not per ip)
const searchLimiter=rateLimit({
    windowMs:60*1000,
    limit:15,
    keyGenerator:(req:express.Request)=>req.user?._id.toString() ?? "anonymous",
    handler:(req:express.Request,res:express.Response)=>{
        res.status(429).json({
            message:false,
            status:429,
            err_message:"too many searches, wait a minute and try again"
        })
    }
})

router.post(
    "/search",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.student]),
    searchLimiter,
    Validation(searchSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await assistantService.search(req.body as ISearchBody, req.user!);
            return { status: 200, message: true, data };
        }
    )
);

// uploads the real MongoDB data to the AI index. It only upserts, the old sample ids must be cleared on the AI side
router.post(
    "/sync",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await assistantService.sync();
            return { status: 200, message: true, data };
        }
    )
);

// ---------- faq (admin) ----------

router.get(
    "/health",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await assistantService.health();
            return { status: 200, message: true, data };
        }
    )
);

router.get(
    "/faqs",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    Validation(listFaqSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await assistantService.listFaqs(req.query as { page?: number; limit?: number });
            return { status: 200, message: true, data };
        }
    )
);

router.post(
    "/faqs",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    Validation(createFaqSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await assistantService.createFaq(req.body);
            return { status: 201, message: true, data, extra: "faq created, it must be indexed in the AI service before it can be found" };
        }
    )
);

router.patch(
    "/faqs/:faqId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    Validation(updateFaqSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await assistantService.updateFaq(req.params.faqId as string, req.body);
            return { status: 200, message: true, data };
        }
    )
);

router.delete(
    "/faqs/:faqId",
    authentication(TOKEN_TYPE.access),
    authorization([RoleEnum.admin]),
    Validation(faqParamsSchema),
    responseFormatter(
        async (req: express.Request, res: express.Response, next: express.NextFunction) => {
            const data = await assistantService.removeFaq(req.params.faqId as string);
            return { status: 200, message: true, data };
        }
    )
);

export default router
