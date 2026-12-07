import express, { NextFunction, Request, Response } from 'express'
import { connectionDB } from './DB/connection.db.js';
import cors from "cors"
import{rateLimit}from "express-rate-limit"
import { globalError } from './middleware/error.middleware.js';
import { authRouter, bookingRouter, favoriteRouter, notificationRouter, occupancyRouter, propertyRouter, userRouter } from './modules/index.js';
import { AppException } from './common/exception';
import { ALLOWED_ORIGINS, PORT, PROJECT_NAME } from './config/config.service.js';
import { RedisInstance } from './DB/redis.connection.js';
const app:express.Application=express()

const limiter=rateLimit({
    windowMs:60*10*1000,
    limit:300,
    handler:(req:Request,res:Response)=>{
        res.status(429).json({
            message:false,
            status:429,
            err_message:"too many requests"
        })
    }
})

const authLimiter=rateLimit({
    windowMs:60*10*1000,
    limit:40,
    handler:(req:Request,res:Response)=>{
        res.status(429).json({
            message:false,
            status:429,
            err_message:"too many requests"
        })
    }
})

export const bootstrap=async()=>{
    app.use(
        express.json({limit:"1mb"}),
        cors({
            origin(origin,callback){
                if(!origin || ALLOWED_ORIGINS.includes(origin))
                    return callback(null,true)
                callback(new AppException("origin not allowed",403))
            },
            credentials:true
        }),
        limiter
    )

    await connectionDB()
    await RedisInstance.connect()

    app.get("/",(req:Request,res:Response,next:NextFunction)=>{
        res.status(200).json({
            message:`welcome to ${PROJECT_NAME} server`
        })
    })

    app.use("/auth",authLimiter,authRouter)
    app.use("/user",userRouter)
    app.use("/property",propertyRouter)
    app.use("/favorite",favoriteRouter)
    app.use("/booking",bookingRouter)
    app.use("/occupancy",occupancyRouter)
    app.use("/notification",notificationRouter)

    app.use((req:Request,res:Response,next:NextFunction)=>{
        throw new AppException("the url is wrong",404)
    })

    app.use(globalError)

    app.listen(PORT,()=>{
        console.log("app is listen on port ",PORT);
    })
}
