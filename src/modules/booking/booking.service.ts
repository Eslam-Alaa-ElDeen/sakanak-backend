import { randomInt } from "node:crypto";
import aiSyncService from "../../common/service/ai-sync.service.js";
import { HydratedDocument, QueryFilter, Types } from "mongoose";
import { BookingRepo } from "../../DB/repositories/booking.repo.js";
import { BedRepo } from "../../DB/repositories/bed.repo.js";
import { PropertyRepo } from "../../DB/repositories/property.repo.js";
import { Ibooking, Iuser } from "../../common/interface";
import {
    BedStatusEnum,
    BookingFilterEnum,
    BookingStatusEnum,
    GenderPolicyEnum,
    NotificationTypeEnum,
    PropertyStatusEnum
} from "../../common/utils/index.js";
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException
} from "../../common/exception/app.exception.js";
import { Decrypt } from "../../common/security/encryption.security.js";
import notificationService from "../notification/notification.service.js";
import { fcmService } from "../../common/service/notification.service.js";

const MAX_PENDING_PER_STUDENT = 5;

// the tabs of the UI are groups of real statuses
const STATUS_GROUPS: Record<BookingFilterEnum, BookingStatusEnum[]> = {
    [BookingFilterEnum.pending]: [BookingStatusEnum.pending],
    [BookingFilterEnum.approved]: [BookingStatusEnum.approved, BookingStatusEnum.movedIn, BookingStatusEnum.movedOut],
    [BookingFilterEnum.rejected]: [BookingStatusEnum.rejected],
    [BookingFilterEnum.cancelled]: [BookingStatusEnum.cancelled],
};

type UserDoc = HydratedDocument<Iuser>;

interface IPopulatedBooking {
    _id: Types.ObjectId;
    code: string;
    status: BookingStatusEnum;
    moveInDate: Date;
    durationMonths: number;
    pricePerMonth: number;
    rejectReason?: string;
    createdAt: Date;
    studentId?: {
        _id: Types.ObjectId;
        fullName: string;
        image?: string;
        university?: string;
        faculty?: string;
        verifiedAt?: Date;
    } | null;
    ownerId?: { _id: Types.ObjectId; fullName: string; image?: string; phone?: string } | null;
    propertyId?: {
        _id: Types.ObjectId;
        title: string;
        type: string;
        photos: string[];
        area?: string;
        city?: string;
        rooms: { _id: Types.ObjectId; name: string }[];
    } | null;
    bedId?: { _id: Types.ObjectId; label: string; roomId: Types.ObjectId } | null;
}

class BookingService {
    private readonly bookingRepo = new BookingRepo();
    private readonly bedRepo = new BedRepo();
    private readonly propertyRepo = new PropertyRepo();
    private readonly fcmService =  fcmService;

    constructor() {}

    private async generateCode(): Promise<string> {
        let code = `SK-${randomInt(100000, 1000000)}`;
        while (await this.bookingRepo.findOne({ code })) {
            code = `SK-${randomInt(100000, 1000000)}`;
        }
        return code;
    }

    private async countByGroup(base: QueryFilter<Ibooking>) {
        const [all, pending, approved, rejected, cancelled] = await Promise.all([
            this.bookingRepo.countDocuments(base),
            ...Object.values(BookingFilterEnum).map((group) =>
                this.bookingRepo.countDocuments({ ...base, status: { $in: STATUS_GROUPS[group] } })
            ),
        ]);
        return { all, pending, approved, rejected, cancelled };
    }

    // ---------- student ----------

    async create(
        { bedId, moveInDate, durationMonths }: { bedId: string; moveInDate: Date; durationMonths: number },
        user: UserDoc
    ) {
        const bed = await this.bedRepo.findById(bedId);
        if (!bed) {
            throw new NotFoundException("Bed not found");
        }

        const property = await this.propertyRepo.findOne({
            _id: bed.propertyId,
            status: PropertyStatusEnum.active,
        });
        if (!property) {
            throw new NotFoundException("Property not found");
        }

        if (bed.status !== BedStatusEnum.available) {
            throw new ConflictException("this bed is not available");
        }

        if (property.genderPolicy !== GenderPolicyEnum.any) {
            if (!user.gender) {
                throw new BadRequestException("add your gender to your profile before booking this property");
            }
            if ((user.gender as string) !== (property.genderPolicy as string)) {
                throw new ForbiddenException(`this property accepts ${property.genderPolicy} students only`);
            }
        }

        const liveRequest = await this.bookingRepo.findOne({
            studentId: user._id,
            bedId: bed._id,
            status: { $in: [BookingStatusEnum.pending, BookingStatusEnum.approved, BookingStatusEnum.movedIn] },
        });
        if (liveRequest) {
            throw new ConflictException("you already have a request for this bed");
        }

        const pendingCount = await this.bookingRepo.countDocuments({
            studentId: user._id,
            status: BookingStatusEnum.pending,
        });
        if (pendingCount >= MAX_PENDING_PER_STUDENT) {
            throw new ConflictException(`you can have ${MAX_PENDING_PER_STUDENT} pending requests at most`);
        }

        const booking = await this.bookingRepo.create({
            data: {
                code: await this.generateCode(),
                studentId: user._id,
                ownerId: property.owner,
                propertyId: property._id,
                bedId: bed._id,
                moveInDate,
                durationMonths,
                pricePerMonth: bed.price,
            },
        });

        await notificationService.notify({
            userId: property.owner,
            type: NotificationTypeEnum.booking,
            title: "New booking request",
            body: `${user.fullName} requested Bed ${bed.label} in ${property.title}.`,
            data: { bookingId: booking._id.toString(), propertyId: property._id.toString() },
        });

        await this.fcmService.sendNotifications({
            tokens:await this.fcmService.getFCMs({userId:user._id}),
            notification:{
                title:"New booking request",
                body:`${user.fullName} requested Bed ${bed.label} in ${property.title}.`
            }
        })

        return booking;
    }

    async listMine(
        { status, page, limit }: { status?: BookingFilterEnum; page?: number; limit?: number },
        user: UserDoc
    ) {
        const filter: QueryFilter<Ibooking> = { studentId: user._id };
        if (status) filter.status = { $in: STATUS_GROUPS[status] };

        const [{ dataInfo, data }, counts] = await Promise.all([
            this.bookingRepo.paginate(filter, {
                page: page ?? 1,
                limit: limit ?? 10,
                sort: { createdAt: -1 },
                populate: [
                    { path: "propertyId", select: "title type photos area city rooms" },
                    { path: "bedId", select: "label roomId" },
                    { path: "ownerId", select: "fullName image phone" },
                ],
            }),
            this.countByGroup({ studentId: user._id }),
        ]);

        const items = await Promise.all(
            data.map(async (doc) => {
                const booking = doc as unknown as IPopulatedBooking;
                const revealContact =
                    booking.status === BookingStatusEnum.approved || booking.status === BookingStatusEnum.movedIn;
                const roomName =
                    booking.propertyId?.rooms.find((room) => booking.bedId && room._id.equals(booking.bedId.roomId))?.name ??
                    null;

                return {
                    _id: booking._id,
                    code: booking.code,
                    status: booking.status,
                    moveInDate: booking.moveInDate,
                    durationMonths: booking.durationMonths,
                    pricePerMonth: booking.pricePerMonth,
                    rejectReason: booking.rejectReason ?? null,
                    createdAt: booking.createdAt,
                    property: booking.propertyId
                        ? {
                            _id: booking.propertyId._id,
                            title: booking.propertyId.title,
                            type: booking.propertyId.type,
                            cover: booking.propertyId.photos[0] ?? null,
                            area: booking.propertyId.area ?? null,
                            city: booking.propertyId.city ?? null,
                        }
                        : null,
                    bed: booking.bedId ? { _id: booking.bedId._id, label: booking.bedId.label, roomName } : null,
                    owner: booking.ownerId
                        ? {
                            _id: booking.ownerId._id,
                            fullName: booking.ownerId.fullName,
                            image: booking.ownerId.image ?? null,
                            phone: revealContact && booking.ownerId.phone ? await Decrypt(booking.ownerId.phone) : null,
                        }
                        : null,
                };
            })
        );

        return { counts, dataInfo, data: items };
    }

    async cancel(bookingId: string, user: UserDoc) {
        const before = await this.bookingRepo.findOneAndUpdate(
            {
                _id: bookingId,
                studentId: user._id,
                status: { $in: [BookingStatusEnum.pending, BookingStatusEnum.approved] },
            },
            { status: BookingStatusEnum.cancelled },
            { returnDocument: "before" }
        );
        if (!before) {
            throw new NotFoundException("Booking not found or it cannot be cancelled");
        }

        // an approved request was holding the bed, so we release it
        if (before.status === BookingStatusEnum.approved) {
            await this.bedRepo.findOneAndUpdate(
                { _id: before.bedId, bookingId: before._id, status: BedStatusEnum.pending },
                { status: BedStatusEnum.available, $unset: { tenantId: "", bookingId: "" } }
            );
            void aiSyncService.syncBed(before.bedId);
        }

        await notificationService.notify({
            userId: before.ownerId,
            type: NotificationTypeEnum.booking,
            title: "Booking cancelled",
            body: `${user.fullName} cancelled request ${before.code}.`,
            data: { bookingId: before._id.toString() },
        });


        return { _id: before._id, status: BookingStatusEnum.cancelled };
    }

    // ---------- owner ----------

    async listRequests(
        { status, page, limit }: { status?: BookingFilterEnum; page?: number; limit?: number },
        user: UserDoc
    ) {
        const filter: QueryFilter<Ibooking> = { ownerId: user._id };
        // cancelled requests are not interesting for the owner
        filter.status = status
            ? { $in: STATUS_GROUPS[status] }
            : { $ne: BookingStatusEnum.cancelled };

        const [{ dataInfo, data }, counts] = await Promise.all([
            this.bookingRepo.paginate(filter, {
                page: page ?? 1,
                limit: limit ?? 10,
                sort: { createdAt: -1 },
                populate: [
                    { path: "studentId", select: "fullName image university faculty verifiedAt" },
                    { path: "propertyId", select: "title" },
                    { path: "bedId", select: "label" },
                ],
            }),
            this.countByGroup({ ownerId: user._id, status: { $ne: BookingStatusEnum.cancelled } }),
        ]);

        const items = data.map((doc) => {
            const booking = doc as unknown as IPopulatedBooking;
            return {
                _id: booking._id,
                code: booking.code,
                status: booking.status,
                moveInDate: booking.moveInDate,
                durationMonths: booking.durationMonths,
                pricePerMonth: booking.pricePerMonth,
                rejectReason: booking.rejectReason ?? null,
                createdAt: booking.createdAt,
                student: booking.studentId
                    ? {
                        _id: booking.studentId._id,
                        fullName: booking.studentId.fullName,
                        image: booking.studentId.image ?? null,
                        university: booking.studentId.university ?? null,
                        faculty: booking.studentId.faculty ?? null,
                        isVerified: !!booking.studentId.verifiedAt,
                    }
                    : null,
                property: booking.propertyId ? { _id: booking.propertyId._id, title: booking.propertyId.title } : null,
                bed: booking.bedId ? { _id: booking.bedId._id, label: booking.bedId.label } : null,
            };
        });

        return { counts: { ...counts, cancelled: undefined }, dataInfo, data: items };
    }

    async approve(bookingId: string, owner: UserDoc) {
        const booking = await this.bookingRepo.findOne({
            _id: bookingId,
            ownerId: owner._id,
            status: BookingStatusEnum.pending,
        });
        if (!booking) {
            throw new NotFoundException("Booking request not found or already handled");
        }

        // 1) hold the bed. Only one request can win this atomic update
        const bed = await this.bedRepo.findOneAndUpdate(
            { _id: booking.bedId, status: BedStatusEnum.available },
            { status: BedStatusEnum.pending, tenantId: booking.studentId, bookingId: booking._id }
        );
        if (!bed) {
            throw new ConflictException("this bed is no longer available");
        }
        // a held bed must not appear in the assistant results
        void aiSyncService.syncBed(bed._id);

        // 2) approve the request, and give the bed back if somebody changed it in the meantime
        const approved = await this.bookingRepo.findOneAndUpdate(
            { _id: booking._id, status: BookingStatusEnum.pending },
            { status: BookingStatusEnum.approved, approvedAt: new Date() }
        );
        if (!approved) {
            await this.bedRepo.findOneAndUpdate(
                { _id: bed._id, bookingId: booking._id },
                { status: BedStatusEnum.available, $unset: { tenantId: "", bookingId: "" } }
            );
            void aiSyncService.syncBed(bed._id);
            throw new ConflictException("the request was changed, try again");
        }

        // 3) the other requests on the same bed can't be served anymore
        const others = await this.bookingRepo.find({
            bedId: booking.bedId,
            status: BookingStatusEnum.pending,
            _id: { $ne: booking._id },
        });
        if (others.length) {
            await this.bookingRepo.updateMany({
                filter: { _id: { $in: others.map((other) => other._id) }, status: BookingStatusEnum.pending },
                update: {
                    status: BookingStatusEnum.rejected,
                    rejectReason: "The bed was allocated to another request",
                },
            });
            await Promise.all(
                others.map((other) =>{
                        notificationService.notify({
                        userId: other.studentId,
                        type: NotificationTypeEnum.booking,
                        title: "Request not accepted",
                        body: `Bed ${bed.label} was allocated to another student (${other.code}).`,
                        data: { bookingId: other._id.toString() },
                    })
                })
            );
        }

        await notificationService.notify({
            userId: booking.studentId,
            type: NotificationTypeEnum.booking,
            title: "Booking approved",
            body: `Your request ${booking.code} was approved. You can now see the owner's contact details.`,
            data: { bookingId: booking._id.toString() },
        });

        return approved;
    }

    async reject(bookingId: string, { reason }: { reason?: string }, owner: UserDoc) {
        const booking = await this.bookingRepo.findOneAndUpdate(
            { _id: bookingId, ownerId: owner._id, status: BookingStatusEnum.pending },
            { status: BookingStatusEnum.rejected, ...(reason ? { rejectReason: reason } : {}) }
        );
        if (!booking) {
            throw new NotFoundException("Booking request not found or already handled");
        }

        await notificationService.notify({
            userId: booking.studentId,
            type: NotificationTypeEnum.booking,
            title: "Booking rejected",
            body: `Your request ${booking.code} was rejected${reason ? `: ${reason}` : "."}`,
            data: { bookingId: booking._id.toString() },
        });

        return booking;
    }
}

export default new BookingService();
