import { NextFunction, Request, Response } from 'express'
import { MulterError } from "multer";
import { Ierror } from '../common/interface';
import { NODE_ENV } from '../config/config.service.js';

type GlobalErrorType=Ierror & {code?:number}

export const globalError=(err:GlobalErrorType,req:Request,res:Response,next:NextFunction)=>{
    if(res.headersSent) return next(err)

    let status = err.status || 500;
    let message = err.message;

    if(err.name==="CastError"){
        status=400
        message="Invalid id"
    }else if(err.code===11000){
        status=409
        message="Duplicate value"
    }else if(err instanceof MulterError){
        status=400
    }

    const isProduction=NODE_ENV==="production"
    if(status>=500){
        console.error(err)
        if(isProduction) message="Internal server error"
    }

    return res
    .status(status)
    .json({
        message:false,
        status,
        err_message: message,
        cause: status>=500 && isProduction ? undefined : err.cause,
        stack: isProduction ? undefined : err.stack,
    });
}
