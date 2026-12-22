import { randomInt } from "node:crypto";
import aiSyncService from "../../common/service/ai-sync.service.js";
import { HydratedDocument, QueryFilter, Types } from "mongoose";
import { BookingRepo } from "../../DB/repositories/booking.repo.js";
import { BedRepo } from "../../DB/repositories/bed.repo.js";
import { PropertyRepo } from "../../DB/repositories/property.repo.js";
import { Ibooking, Iproperty, Iuser } from "../../common/interface";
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

const MAX_PENDING_PER_STUDENT = 5;

// the tabs of the UI are groups of real statuses
const STATUS_GROUPS: Record<BookingFilterEnum, BookingStatusEnum[]> = {
    [BookingFilterEnum.pending]: [BookingStatusEnum.pending],
    [BookingFilterEnum.approved]: [BookingStatusEnum.approved, BookingStatusEnum.movedIn, BookingStatusEnum.movedOut],
    [BookingFilterEnum.rejected]: [BookingStatusEnum.rejected],
    [BookingFilterEnum.cancelled]: [BookingStatusEnum.cancelled],
};

type UserDoc = HydratedDocument<Iuser>;
type BookingDoc = HydratedDocument<Ibooking>;

// a request in one of these statuses still counts (it holds a bed or may hold one)
const LIVE_STATUSES = [BookingStatusEnum.pending, BookingStatusEnum.approved, BookingStatusEnum.movedIn];

interface IPopulatedBooking {
    _id: Types.ObjectId;
    code: string;
    status: BookingStatusEnum;
    moveInDate: Date;
    durationMonths: number;
    pricePerMonth: number;
    rejectReason?: string;
    isWholeProperty?: boolean;
    bedIds?: Types.ObjectId[];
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

    private assertGenderPolicy(property: Iproperty, user: UserDoc): void {
        if (property.genderPolicy === GenderPolicyEnum.any) return;
        if (!user.gender) {
            throw new BadRequestException("add your gender to your profile before booking this property");
        }
        if ((user.gender as string) !== (property.genderPolicy as string)) {
            throw new ForbiddenException(`this property accepts ${property.genderPolicy} students only`);
        }
    }

    // gives back every bed that this booking holds (approve failed / approved booking cancelled)
    private async releaseBeds(bookingId: Types.ObjectId, from: BedStatusEnum) {
        await this.bedRepo.updateMany({
            filter: { bookingId, status: from },
            update: { status: BedStatusEnum.available, $unset: { tenantId: "", bookingId: "" } },
        });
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

        this.assertGenderPolicy(property, user);

        const liveRequest = await this.bookingRepo.findOne({
            studentId: user._id,
            $or: [{ bedId: bed._id }, { bedIds: bed._id }],
            status: { $in: LIVE_STATUSES },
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

        return booking;
    }

    // the student asks for the whole property: every bed in one request.
    // Allowed only while none of its beds is held or occupied.
    async createWholeProperty(
        { propertyId, moveInDate, durationMonths }: { propertyId: string; moveInDate: Date; durationMonths: number },
        user: UserDoc
    ) {
        const property = await this.propertyRepo.findOne({
            _id: propertyId,
            status: PropertyStatusEnum.active,
        });
        if (!property) {
            throw new NotFoundException("Property not found");
        }

        this.assertGenderPolicy(property, user);

        const beds = await this.bedRepo.find({ propertyId: property._id }, { sort: { label: 1 } });
        if (!beds.length) {
            throw new ConflictException("this property has no beds");
        }
        if (beds.some((bed) => bed.status !== BedStatusEnum.available)) {
            throw new ConflictException("the whole property can be booked only when none of its beds is booked");
        }

        const liveRequest = await this.bookingRepo.findOne({
            studentId: user._id,
            propertyId: property._id,
            status: { $in: LIVE_STATUSES },
        });
        if (liveRequest) {
            throw new ConflictException("you already have a request in this property, cancel it first");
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
                bedId: beds[0]!._id,
                bedIds: beds.map((bed) => bed._id),
                isWholeProperty: true,
                moveInDate,
                durationMonths,
                pricePerMonth: beds.reduce((sum, bed) => sum + bed.price, 0),
            },
        });

        await notificationService.notify({
            userId: property.owner,
            type: NotificationTypeEnum.booking,
            title: "New whole property request",
            body: `${user.fullName} requested the whole property ${property.title} (${beds.length} beds).`,
            data: { bookingId: booking._id.toString(), propertyId: property._id.toString() },
        });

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
                    isWholeProperty: !!booking.isWholeProperty,
                    bedsCount: booking.isWholeProperty ? booking.bedIds?.length ?? 0 : 1,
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
                    bed: booking.bedId && !booking.isWholeProperty
                        ? { _id: booking.bedId._id, label: booking.bedId.label, roomName }
                        : null,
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

        // an approved request was holding the bed(s), so we release it
        if (before.status === BookingStatusEnum.approved && before.isWholeProperty) {
            await this.releaseBeds(before._id, BedStatusEnum.pending);
            void aiSyncService.syncProperty(before.propertyId);
        } else if (before.status === BookingStatusEnum.approved) {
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
                isWholeProperty: !!booking.isWholeProperty,
                bedsCount: booking.isWholeProperty ? booking.bedIds?.length ?? 0 : 1,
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
                bed: booking.bedId && !booking.isWholeProperty
                    ? { _id: booking.bedId._id, label: booking.bedId.label }
                    : null,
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

        if (booking.isWholeProperty) {
            return await this.approveWholeProperty(booking);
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
        //    (a whole-property request that includes this bed can't be served either)
        const others = await this.bookingRepo.find({
            $or: [{ bedId: booking.bedId }, { bedIds: booking.bedId }],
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

    private async approveWholeProperty(booking: BookingDoc) {
        const bedIds = booking.bedIds ?? [];

        // the request covers the beds that existed when it was made, the property must still have exactly those
        const currentBeds = await this.bedRepo.find({ propertyId: booking.propertyId });
        const sameBeds =
            currentBeds.length === bedIds.length &&
            currentBeds.every((bed) => bedIds.some((id) => id.equals(bed._id)));
        if (!bedIds.length || !sameBeds) {
            throw new ConflictException(
                "the rooms or beds of the property changed after this request, reject it so the student can request again"
            );
        }

        // 1) hold every bed at once. All or nothing: if one bed was taken, give back the ones we got
        const held = await this.bedRepo.updateMany({
            filter: { _id: { $in: bedIds }, propertyId: booking.propertyId, status: BedStatusEnum.available },
            update: { status: BedStatusEnum.pending, tenantId: booking.studentId, bookingId: booking._id },
        });
        if (held.modifiedCount !== bedIds.length) {
            await this.releaseBeds(booking._id, BedStatusEnum.pending);
            throw new ConflictException("a bed in this property is no longer available");
        }

        // 2) approve the request, and give the beds back if somebody changed it in the meantime
        const approved = await this.bookingRepo.findOneAndUpdate(
            { _id: booking._id, status: BookingStatusEnum.pending },
            { status: BookingStatusEnum.approved, approvedAt: new Date() }
        );
        if (!approved) {
            await this.releaseBeds(booking._id, BedStatusEnum.pending);
            throw new ConflictException("the request was changed, try again");
        }
        // held beds must not appear in the assistant results
        void aiSyncService.syncProperty(booking.propertyId);

        // 3) every other pending request in this property can't be served anymore
        const others = await this.bookingRepo.find({
            propertyId: booking.propertyId,
            status: BookingStatusEnum.pending,
            _id: { $ne: booking._id },
        });
        if (others.length) {
            await this.bookingRepo.updateMany({
                filter: { _id: { $in: others.map((other) => other._id) }, status: BookingStatusEnum.pending },
                update: {
                    status: BookingStatusEnum.rejected,
                    rejectReason: "The whole property was booked by another student",
                },
            });
            await Promise.all(
                others.map((other) =>
                    notificationService.notify({
                        userId: other.studentId,
                        type: NotificationTypeEnum.booking,
                        title: "Request not accepted",
                        body: `The whole property was booked by another student (${other.code}).`,
                        data: { bookingId: other._id.toString() },
                    })
                )
            );
        }

        await notificationService.notify({
            userId: booking.studentId,
            type: NotificationTypeEnum.booking,
            title: "Booking approved",
            body: `Your request ${booking.code} for the whole property was approved. You can now see the owner's contact details.`,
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
