import { HydratedDocument } from "mongoose"
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    InternalServerErrorException,
    TooManyRequestsException,
    UnauthorizedException
} from "../../common/exception"
import { Iuser } from "../../common/interface"
import { Compare, HashDeterministic } from "../../common/security"
import { UserRepo } from "../../DB/repositories/user.repo.js"
import {
    createOTP,
    emailTemplate,
    GenderEnum,
    normalizePhone,
    otp_key,
    otp_key_attempts,
    otp_key_trails,
    RoleEnum,
    sendEmail
} from "../../common/utils/index.js"
import { RedisInstance } from "../../DB/redis.connection.js"
import { tokenService } from "../../common/service/token.service.js"
import { OTP_MAX_ATTEMPTS, OTP_MAX_TRAILS, OTP_TRAILS_TTL, OTP_TTL, SALT } from "../../config/config.service.js"
import { Hash } from "../../common/security"
import { fcmService } from "../../common/service/notification.service.js"
import { log } from "console"



class AuthService{
    private readonly userRepo=new UserRepo();
    private readonly cacheService=RedisInstance;
    private readonly fcmService=fcmService;

    constructor(){}

    private formatUser(user:HydratedDocument<Iuser>){
        return {
            _id:user._id,
            fullName:user.fullName,
            email:user.email,
            role:user.role,
            image:user.image ?? null,
        }
    }

    async sendEmailOTP (email:string, action:string):Promise<void>{

        const ttlExist=await this.cacheService.ttl(otp_key(email, action))
        if(ttlExist>1)
            throw new ConflictException(`the old OTP is active to use ,you can resend a new OTP after ${ttlExist} seconds`)

        const currTrails=await this.cacheService.incr(otp_key_trails(email, action))
        if (currTrails === 1) {
            await this.cacheService.expire({
                key: otp_key_trails(email, action),
                ttl: OTP_TRAILS_TTL
            });
        }
        if(currTrails>OTP_MAX_TRAILS)
            throw new TooManyRequestsException("You have made too many requests ,try again later")

        const otp=createOTP()
        await this.cacheService.setValue({
            key:otp_key(email, action),
            value:await Hash(otp,SALT),
            ttl:OTP_TTL
        })
        await this.cacheService.deleteKey(otp_key_attempts(email, action))

        try {
            await sendEmail({
                to: email,
                subject: action === "ConfirmEmail" ? "Confirm email" : "Reset password",
                html: emailTemplate({
                    title: action === "ConfirmEmail" ? "Verify your email" : "Reset your password",
                    subtitle: "Use the code below to finish",
                    otp,
                    otpExpiry: "This code expires in 5 minutes.",
                })
            })
        } catch (error) {
            console.error("failed to send otp email", error)
            await this.cacheService.deleteKey(otp_key(email, action))
            throw new InternalServerErrorException("failed to send the email, try again later")
        }
    }

    // checks the otp and counts wrong attempts so it can't be brute forced
    private async verifyOTP(email:string, action:string, otp:string):Promise<void>{
        const attemptsKey=otp_key_attempts(email, action)
        const attempts=Number(await this.cacheService.getValue(attemptsKey) ?? 0)
        if(attempts>=OTP_MAX_ATTEMPTS)
            throw new TooManyRequestsException("too many wrong attempts, request a new OTP")

        const cipherOTP=await this.cacheService.getValue(otp_key(email, action))
        if(!cipherOTP)
            throw new BadRequestException("OTP is wrong or expired")

        if(!(await Compare(otp,cipherOTP))){
            const currAttempts=await this.cacheService.incr(attemptsKey)
            if(currAttempts===1)
                await this.cacheService.expire({key:attemptsKey,ttl:OTP_TTL})
            if(currAttempts>=OTP_MAX_ATTEMPTS)
                await this.cacheService.deleteKey(otp_key(email, action))
            throw new BadRequestException("OTP is wrong or expired")
        }

        await this.cacheService.deleteKey([otp_key(email, action),attemptsKey])
    }

    async signup(inputs:{role:RoleEnum,fullName:string,email:string,phone:string,password:string,gender?:GenderEnum}){
        const { role, fullName, email, phone, password,gender } = inputs;

        const existEmail = await this.userRepo.findOne({ email });
        if (existEmail) {
            throw new ConflictException("email already exist go to login");
        }

        const existPhone = await this.userRepo.findOne({ phoneHash: HashDeterministic(phone) });
        if (existPhone) {
            throw new ConflictException("phone already exist go to login");
        }

        const user = await this.userRepo.create({
            data: {
                role,
                fullName,
                email,
                phone,
                password,
                gender
            }
        });

        try {
            await this.sendEmailOTP(email, "ConfirmEmail");
        } catch (error) {
            await this.userRepo.deleteOne({ filter: { _id: user._id } });
            throw error;
        }

        return this.formatUser(user);
    }

    async confirmEmail({ email, otp }: { email: string; otp: string }): Promise<void> {
        const user = await this.userRepo.findOne({
            email,
            confirmEmail: { $exists: false }
        });

        if (!user) {
            throw new BadRequestException("the user not exists or already confirmed");
        }

        await this.verifyOTP(email, "ConfirmEmail", otp);

        user.confirmEmail = new Date();
        await user.save();
    }

    async resendOTP({email}:{email:string}){
        const user=await this.userRepo.findOne({
            email,confirmEmail:{$exists:false}
        })

        if(!user)
            throw new BadRequestException("the user not exists or already confirmed")

        await this.sendEmailOTP(email, "ConfirmEmail")
    }

    async login(
        { identifier, password ,FCM}: { identifier: string; password: string ,FCM?:string}
    ) {
        const filter = identifier.includes("@")
            ? { email: identifier.toLowerCase() }
            : { phoneHash: HashDeterministic(normalizePhone(identifier)) };

        const user = await this.userRepo.findOne(filter);
        if (!user || !(await Compare(password, user.password))) {
            throw new UnauthorizedException("email, phone or password not valid");
        }

        if (!user.confirmEmail) {
            throw new ForbiddenException("please confirm your email first");
        }
        console.log({FCM})
        const credentials = await tokenService.createLoginCredentials({ user });
        if(FCM){
            await this.fcmService.addFCM({
                userId:user._id,
                FCM
            })
        }
        return { ...credentials, user: this.formatUser(user) };
    }

    async forgetPasswordSendOTP({ email }: { email: string }) {
        const user = await this.userRepo.findOne({
            email,
            confirmEmail: { $exists: true },
        });

        // same answer if the email doesn't exist, so nobody can check which emails are registered
        if (!user) {
            return;
        }

        await this.sendEmailOTP(email, "ForgotPassword");
    }

    async updatePasswordVerifyOTP({
        email,
        otp,
        newPassword,
    }: {
        email: string;
        otp: string;
        newPassword: string;
    }) {
        const user = await this.userRepo.findOne({
            email,
            confirmEmail: { $exists: true },
        });

        if (!user) {
            throw new BadRequestException("OTP is wrong or expired");
        }

        await this.verifyOTP(email, "ForgotPassword", otp);

        // the pre save hook hashes the password, so we assign the plain one
        user.password = newPassword;
        user.changeCredentialTime = new Date();
        await user.save();
    }
}

export default new AuthService();
