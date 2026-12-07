import { NextFunction, Request, Response } from "express"
import { IResponse } from "../common/interface/response.interface.js"

type HandlerType=(req:Request,res:Response,next:NextFunction)=>Promise<IResponse|void>

export const responseFormatter=(handler:HandlerType)=>{
    return async(
        req:Request,
        res:Response,
        next:NextFunction
    ):Promise<Response | void>=>{
        const {
            status=200,
            message=true,
            data=undefined,
            extra=undefined
        }:IResponse=await handler(req,res,next) || {};

        if(res.headersSent)return;

        return res.status(status).json({
            message,
            status,
            data,
            extra
        })
    }
}
