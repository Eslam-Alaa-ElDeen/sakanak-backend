import jwt, { JwtPayload, Secret, SignOptions } from "jsonwebtoken";
import { RedisInstance, RedisService } from "../../DB/redis.connection.js";
import {
    ACCESS_TOKEN_EXPIRES_IN,
    ACCESS_TOKEN_SIGNATURE,
    ISSUER,
    REFRESH_TOKEN_EXPIRES_IN,
    REFRESH_TOKEN_SIGNATURE
} from "../../config/config.service.js";
import { randomUUID } from "node:crypto";
import { HydratedDocument } from "mongoose";
import { Iuser } from "../interface/user.interface.js";
import { UnauthorizedException } from "../exception/app.exception.js";

export interface JwtPayloadType extends JwtPayload {
    sub: string;
    jti: string;
    iat: number;
}

export class TokenService {
    private readonly cacheService: RedisService;

    constructor() {
        this.cacheService = RedisInstance;
    }

    async createToken({
        payload = {},
        options = {},
        secret = ACCESS_TOKEN_SIGNATURE
    }: {
        payload: string | Buffer | object;
        secret?: Secret;
        options?: SignOptions;
    }): Promise<string> {
        return jwt.sign(payload, secret, options);
    }

    async verifyToken({
        payload,
        secret = ACCESS_TOKEN_SIGNATURE
    }: {
        payload: string;
        secret?: Secret;
    }): Promise<JwtPayloadType> {
        try {
            const decoded = jwt.verify(payload, secret, { issuer: ISSUER });
            if (
                typeof decoded === "string" ||
                typeof decoded.sub !== "string" ||
                typeof decoded.jti !== "string" ||
                typeof decoded.iat !== "number"
            ) {
                throw new UnauthorizedException("invalid token payload");
            }
            return decoded as JwtPayloadType;
        } catch (error) {
            if (error instanceof UnauthorizedException) throw error;
            throw new UnauthorizedException("invalid or expired token");
        }
    }

    async createLoginCredentials({
        user,
        options
    }: {
        user: HydratedDocument<Iuser>;
        options?: SignOptions;
    }): Promise<{ access_token: string; refresh_token: string }> {
        const jwtid = randomUUID();
        const userId = user._id.toString();

        const access_token = await this.createToken({
            payload: {},
            secret: ACCESS_TOKEN_SIGNATURE,
            options: {
                ...options,
                subject: userId,
                expiresIn: ACCESS_TOKEN_EXPIRES_IN as number,
                issuer: ISSUER,
                jwtid
            }
        });

        const refresh_token = await this.createToken({
            payload: {},
            secret: REFRESH_TOKEN_SIGNATURE,
            options: {
                ...options,
                subject: userId,
                expiresIn: REFRESH_TOKEN_EXPIRES_IN as number,
                issuer: ISSUER,
                jwtid
            }
        });

        return { access_token, refresh_token };
    }

    revokeTokenKey = (payload: JwtPayloadType): string => {
        return `User::${payload.sub}::Revoke_Token::${payload.jti}`;
    };

    createRevokeToken = async (payload: JwtPayloadType): Promise<void> => {
        const REFRESH_EXPIRES_IN= REFRESH_TOKEN_EXPIRES_IN as number
        const refreshExpires = payload.iat + REFRESH_EXPIRES_IN;
        const ttl = refreshExpires - Math.ceil(Date.now() / 1000);
        if (ttl <= 0) return;

        await this.cacheService.setValue({
            key: this.revokeTokenKey(payload),
            value: payload.jti,
            ttl
        });
    };
}

export const tokenService = new TokenService();
