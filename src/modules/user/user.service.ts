import { RedisInstance } from "../../DB/redis.connection.js";
import { UserRepo } from "../../DB/repositories/user.repo.js";
import { BookingRepo } from "../../DB/repositories/booking.repo.js";
import { FavoriteRepo } from "../../DB/repositories/favorite.repo.js";
import { PropertyRepo } from "../../DB/repositories/property.repo.js";
import { HydratedDocument, Types } from "mongoose";
import { Iuser } from "../../common/interface/user.interface.js";
import {
    JwtPayloadType,
    tokenService,
    TokenService,
} from "../../common/service/token.service.js";
import { ACCESS_TOKEN_EXPIRES_IN } from "../../config/config.service.js";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "../../common/exception/app.exception.js";
import { BookingStatusEnum, LogoutTypeEnum, NotificationTypeEnum, PropertyStatusEnum, RoleEnum } from "../../common/utils/index.js";
import { cloudInstance, CloudService } from "../../common/service/s3.service.js";
import { Decrypt } from "../../common/security/encryption.security.js";
import { HashDeterministic } from "../../common/security/hash.security.js";
import notificationService from "../notification/notification.service.js";
import { fcmService } from "../../common/service/notification.service.js";
const FIVE_MINUTES_IN_MS = 5 * 60 * 1000;
const YEAR_IN_MS = 365 * 24 * 60 * 60 * 1000;

class UserService {
    private readonly userRepo = new UserRepo();
    private readonly bookingRepo = new BookingRepo();
    private readonly favoriteRepo = new FavoriteRepo();
    private readonly propertyRepo = new PropertyRepo();
    private readonly cacheService = RedisInstance;
    private readonly tokenService: TokenService = tokenService;
    private readonly cloudService: CloudService = cloudInstance;
    private readonly fcmService=fcmService;

    constructor() {}

    async profile(user: HydratedDocument<Iuser>) {
        const profile = {
            _id: user._id,
            fullName: user.fullName,
            email: user.email,
            phone: user.phone ? await Decrypt(user.phone) : null,
            role: user.role,
            gender: user.gender ?? null,
            language: user.language,
            image: user.image ?? null,
            university: user.university ?? null,
            faculty: user.faculty ?? null,
            studentId: user.studentId ?? null,
            emergencyContact: user.emergencyContact ?? null,
            isVerified: !!user.verifiedAt,
            createdAt: user.createdAt,
        };

        if (user.role === RoleEnum.owner) {
            const [properties, responseRate] = await Promise.all([
                this.propertyRepo.countDocuments({
                    owner: user._id,
                    status: { $ne: PropertyStatusEnum.archived },
                }),
                this.responseRate(user._id),
            ]);

            return {
                ...profile,
                stats: {
                    properties,
                    responseRate,
                    hostingYears: Math.floor((Date.now() - user.createdAt.getTime()) / YEAR_IN_MS),
                },
            };
        }

        const [bookings, saved] = await Promise.all([
            this.bookingRepo.countDocuments({ studentId: user._id }),
            this.favoriteRepo.countDocuments({ userId: user._id }),
        ]);

        return { ...profile, stats: { bookings, saved } };
    }

    // percentage of the requests that the owner already answered (null when there are no requests yet)
    async responseRate(ownerId: Types.ObjectId): Promise<number | null> {
        const [totalRequests, handledRequests] = await Promise.all([
            this.bookingRepo.countDocuments({
                ownerId,
                status: { $ne: BookingStatusEnum.cancelled },
            }),
            this.bookingRepo.countDocuments({
                ownerId,
                status: { $nin: [BookingStatusEnum.cancelled, BookingStatusEnum.pending] },
            }),
        ]);

        return totalRequests ? Math.round((handledRequests / totalRequests) * 100) : null;
    }

    async updateProfile(user: HydratedDocument<Iuser>, body: Partial<Iuser>) {
        if (body.phone && HashDeterministic(body.phone) !== user.phoneHash) {
            const existPhone = await this.userRepo.findOne({
                phoneHash: HashDeterministic(body.phone),
                _id: { $ne: user._id },
            });
            if (existPhone) {
                throw new ConflictException("phone already exist");
            }
            user.phone = body.phone;
        }

        // a changed university / student id has to be verified again
        if (
            (body.university && body.university !== user.university) ||
            (body.studentId && body.studentId !== user.studentId)
        ) {
            user.set("verifiedAt", undefined);
        }

        user.fullName = body.fullName ?? user.fullName;
        user.language = body.language ?? user.language;
        if (body.gender) user.gender = body.gender;
        if (body.university) user.university = body.university;
        if (body.faculty) user.faculty = body.faculty;
        if (body.studentId) user.studentId = body.studentId;
        if (body.emergencyContact) user.emergencyContact = body.emergencyContact;

        await user.save();
        return this.profile(user);
    }

    async switchRole({ role }: { role: RoleEnum }, user: HydratedDocument<Iuser>) {
        if (user.role === RoleEnum.admin) {
            throw new ForbiddenException("admin cannot switch role");
        }
        if (user.role === role) {
            throw new ConflictException(`you are already in ${role} mode`);
        }

        user.role = role;
        await user.save();
        return { role: user.role };
    }

    async rotate(
        payload: JwtPayloadType,
        user: HydratedDocument<Iuser>
    ) {
        const accessExpiresIn = (payload.iat + ACCESS_TOKEN_EXPIRES_IN) * 1000;
        const currentTimeWithBuffer = Date.now() + FIVE_MINUTES_IN_MS;

        if (currentTimeWithBuffer < accessExpiresIn) {
            throw new ConflictException(
                "sorry we cannot create new login credentials while current access token still within valid time range"
            );
        }

        const data = await this.tokenService.createLoginCredentials({ user });
        await this.tokenService.createRevokeToken(payload);
        return data;
    }

    async logout(
        user: HydratedDocument<Iuser>,
        payload: JwtPayloadType,
        { actions = LogoutTypeEnum.ONE }: { actions: LogoutTypeEnum }
    ) {
        switch (actions) {
            case LogoutTypeEnum.ALL: {
                // every token issued before this time is rejected by the authentication middleware
                user.changeCredentialTime = new Date();
                await user.save();
                await this.fcmService.removeFCMUser({userId:user._id})
                return "users logged out successfully";
            }
            case LogoutTypeEnum.ONE:
            default: {
                await this.tokenService.createRevokeToken(payload);
                await this.fcmService.removeFCMUser({userId:user._id})
                return "user logged out successfully";
            }
        }
    }

    async uploadProfileImage(
        user: HydratedDocument<Iuser>,
        file: Express.Multer.File | undefined
    ): Promise<string> {
        if (!file) {
            throw new BadRequestException("image is required");
        }

        const oldImage = user.image
        const imageKey = await this.cloudService.uploadAsset({ file, path: `User/${user._id.toString()}/profile` });

        try {
            user.image = imageKey;
            await user.save();
        } catch (error) {
            await this.cloudService.deleteAsset({ Key: imageKey }).catch(() => null);
            throw error;
        }

        if (oldImage?.length)
            await this.cloudService.deleteAsset({ Key: oldImage }).catch(() => null)
        return imageKey;
    }

    // only property photos and profile images can be streamed
    async getAsset(key: string) {
        const prefix = this.cloudService.prefix;
        const isPropertyPhoto = key.startsWith(`${prefix}/Property/`);
        const isProfileImage = /^[^/]+\/User\/[a-f0-9]{24}\/profile\//.test(key) && key.startsWith(`${prefix}/`);

        if (key.includes("..") || (!isPropertyPhoto && !isProfileImage)) {
            throw new NotFoundException("file not found");
        }

        return await this.cloudService.getAsset({ Key: key }).catch(() => {
            throw new NotFoundException("file not found");
        });
    }

    async verifyUser({ userId }: { userId: string }, { verified }: { verified: boolean }) {
        const user = await this.userRepo.findById(userId);
        if (!user) {
            throw new NotFoundException("User not found");
        }

        if (verified) user.verifiedAt = new Date();
        else user.set("verifiedAt", undefined);
        await user.save();

        if (verified) {
            await notificationService.notify({
                userId: user._id,
                type: NotificationTypeEnum.system,
                title: user.role === RoleEnum.owner ? "Owner verified" : "Student ID Verified",
                body: user.role === RoleEnum.owner
                    ? "Your owner account has been verified."
                    : "Your university student ID has been verified. You now have full access to verified listings.",
            });
        }

        return { _id: user._id, isVerified: !!user.verifiedAt };
    }
}

export default new UserService();
