import { createClient, RedisClientType } from "redis"
import { REDIS_URI } from "../config/config.service.js";

export class RedisService{
    private readonly redisClient:RedisClientType
    constructor(){
        this.redisClient=createClient({
            url: REDIS_URI
        })
        this.handleEvent()
    }

    handleEvent(){
        this.redisClient.on("error",(error)=>{
            console.log('Redis Error:',error.message);
        })
    }

    async connect(){
        await this.redisClient.connect()
        console.log("redis connection stablish successfully");
    }

    setValue = async ({ key, value, ttl }:{key:string,value:string,ttl?:number}) => {
        try {
            const options = ttl ? { EX: ttl } : {};
            return await this.redisClient.set(key, value, options);
        } catch (error) {
            console.error(error, "\n redis setValue Error");
            throw error;
        }
    }

    getValue = async (key:string) => {
        try {
            return await this.redisClient.get(key);
        } catch (error) {
            console.error(error, "\n redis getValue Error");
            throw error;
        }
    }

    ttl = async (key:string) => {
        try {
            return await this.redisClient.ttl(key);
        } catch (error) {
            console.error(error, "\n redis ttl Error");
            throw error;
        }
    }

    expire = async ({ key, ttl }:{key:string,ttl:number}) => {
        try {
            return await this.redisClient.expire(key, ttl);
        } catch (error) {
            console.error(error, "\n redis expire Error");
            throw error;
        }
    }

    deleteKey = async (key:string|string[]) => {
        try {
            return await this.redisClient.del(key);
        } catch (error) {
            console.error(error, "\n redis deleteKey Error");
            throw error;
        }
    }

    keys = async (prefix:string) => {
        try {
            return await this.redisClient.keys(`${prefix}*`);
        } catch (error) {
            console.error(error, "\n redis keys Error");
            throw error;
        }
    }

    incr = async (key:string) => {
        try {
            return await this.redisClient.incr(key);
        } catch (error) {
            console.error(error, "\n redis incr Error");
            throw error;
        }
    }

    existValue = async (key:string) => {
        try {
            return await this.redisClient.exists(key);
        } catch (error) {
            console.error(error, "\n redis exists Error");
            throw error;
        }
    }


    async sAdd({ key, value }: { key: string; value: string }) {
        return await this.redisClient.sAdd(key, value);
    }

    async sRem({ key, value }: { key: string; value: string }) {
        return await this.redisClient.sRem(key, value);
    }

    async sMembers({ key }: { key: string }) {
        return await this.redisClient.sMembers(key);
    }

    async sCard({ key }: { key: string }) {
        return await this.redisClient.sCard(key);
    }
}

export const RedisInstance=new RedisService();
