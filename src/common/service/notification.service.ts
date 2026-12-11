import { App, cert, initializeApp } from "firebase-admin";
import { getMessaging } from "firebase-admin/messaging";
import {readFileSync}from "node:fs"
import { resolve } from "node:path";
import { RedisInstance } from "../../DB/redis.connection.js";
import mongoose from "mongoose";

export type UserIdType=string|mongoose.Types.ObjectId
export class NotificationService{
    private client:App
    private redisInstance=RedisInstance
    constructor(){
        this.client=initializeApp({
            credential:cert(JSON.parse(readFileSync(resolve("src/config/sakanakdmu-firebase-adminsdk-fbsvc-a600af5db1.json"))as unknown as string))
        })
    }

    key({ userId }: { userId: UserIdType }) {
        return `user:FCM:${userId.toString()}`;
    }

    async addFCM({ userId, FCM }: { userId: UserIdType; FCM: string }) {
        return await this.redisInstance.sAdd({ key: this.key({ userId }), value: FCM });
    }

    async removeFCM({ userId, FCM }: { userId: UserIdType; FCM: string }) {
        return await this.redisInstance.sRem({ key: this.key({ userId }), value: FCM });
    }

    async getFCMs({ userId }: { userId: UserIdType }) {
        return await this.redisInstance.sMembers({ key: this.key({ userId }) });
    }

    async hasFCMs({ userId }: { userId: UserIdType }) {
        return await this.redisInstance.sCard({ key: this.key({ userId }) });
    }

    async removeFCMUser({ userId }: { userId: UserIdType }) {
        return await this.redisInstance.deleteKey( this.key({ userId }) );
    }

    async sendNotification({
            token,
            notification
        }:{
            token:string,
            notification:{
                title:string,
                body:string,
                imageUrl?:string
            }
        }){
        return await getMessaging(this.client).send({
            token,
            notification
        })
    }

    async sendNotifications({
            tokens,
            notification
        }:{
            tokens:string[],
            notification:{
                title:string,
                body:string,
                imageUrl?:string
            }
        }){
        return await Promise.allSettled(
            tokens.map(token=>this.sendNotification({token,notification}))
        )
    }
}


export const fcmService= new NotificationService()