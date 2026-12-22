import { HydratedDocument, Types } from "mongoose";
import aiSyncService from "../../common/service/ai-sync.service.js";
import { BedRepo } from "../../DB/repositories/bed.repo.js";
import { BookingRepo } from "../../DB/repositories/booking.repo.js";
import { PropertyRepo } from "../../DB/repositories/property.repo.js";
import { Iuser } from "../../common/interface";
import {
    BedStatusEnum,
    BookingStatusEnum,
    NotificationTypeEnum,
    PropertyStatusEnum
} from "../../common/utils/index.js";
import { ConflictException, NotFoundException } from "../../common/exception/app.exception.js";
import { Decrypt } from "../../common/security/encryption.security.js";
import notificationService from "../notification/notification.service.js";

type UserDoc = HydratedDocument<Iuser>;

interface IPopulatedBed {
    _id: Types.ObjectId;
    roomId: Types.ObjectId;
    label: string;
    price: number;
    status: BedStatusEnum;
    tenantId?: { _id: Types.ObjectId; fullName: string; email: string; image?: string; phone?: string } | null;
    bookingId?: {
        _id: Types.ObjectId;
        code: string;
        moveInDate: Date;
        durationMonths: number;
        movedInAt?: Date;
    } | null;
}

// a cell that starts with = + - @ can run as a formula when the csv is opened in Excel
const csvCell = (value: unknown): string => {
    let text = value === undefined || value === null ? "" : String(value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
};

class OccupancyService {
    private readonly bedRepo = new BedRepo();
    private readonly bookingRepo = new BookingRepo();
    private readonly propertyRepo = new PropertyRepo();

    constructor() {}

    private async findOwnedProperty(propertyId: string | Types.ObjectId, owner: UserDoc) {
        const property = await this.propertyRepo.findOne({
            _id: propertyId,
            owner: owner._id,
            status: { $ne: PropertyStatusEnum.archived },
        });
        if (!property) {
            throw new NotFoundException("Invalid Property Id or Not Authorized");
        }
        return property;
    }

    private async getBeds(propertyId: Types.ObjectId): Promise<IPopulatedBed[]> {
        const beds = await this.bedRepo.find(
            { propertyId },
            {
                sort: { label: 1 },
                populate: [
                    { path: "tenantId", select: "fullName email image phone" },
                    { path: "bookingId", select: "code moveInDate durationMonths movedInAt" },
                ],
            }
        );
        return beds as unknown as IPopulatedBed[];
    }

    async getProperty(propertyId: string, owner: UserDoc) {
        const property = await this.findOwnedProperty(propertyId, owner);
        const beds = await this.getBeds(property._id);

        const occupied = beds.filter((bed) => bed.status === BedStatusEnum.occupied).length;
        const pending = beds.filter((bed) => bed.status === BedStatusEnum.pending).length;
        const available = beds.filter((bed) => bed.status === BedStatusEnum.available).length;

        const rooms = property.rooms.map((room) => {
            const roomBeds = beds.filter((bed) => room._id.equals(bed.roomId));
            return {
                _id: room._id,
                name: room.name,
                label: room.label ?? null,
                summary: {
                    total: roomBeds.length,
                    occupied: roomBeds.filter((bed) => bed.status === BedStatusEnum.occupied).length,
                },
                beds: roomBeds.map((bed) => ({
                    _id: bed._id,
                    label: bed.label,
                    price: bed.price,
                    status: bed.status,
                    tenant: bed.tenantId
                        ? { _id: bed.tenantId._id, fullName: bed.tenantId.fullName, image: bed.tenantId.image ?? null }
                        : null,
                    booking: bed.bookingId
                        ? {
                            _id: bed.bookingId._id,
                            code: bed.bookingId.code,
                            moveInDate: bed.bookingId.moveInDate,
                            durationMonths: bed.bookingId.durationMonths,
                        }
                        : null,
                })),
            };
        });

        return {
            property: { _id: property._id, title: property.title, address: property.address ?? null, status: property.status },
            summary: {
                total: beds.length,
                occupied,
                pending,
                available,
                occupancyRate: beds.length ? Math.round((occupied / beds.length) * 1000) / 10 : 0,
            },
            rooms,
        };
    }

    // pending bed (approved request) -> occupied bed (agreement signed and student moved in)
    async confirmMoveIn(bedId: string, owner: UserDoc) {
        const bed = await this.bedRepo.findById(bedId);
        if (!bed) {
            throw new NotFoundException("Bed not found");
        }
        await this.findOwnedProperty(bed.propertyId, owner);

        if (bed.status !== BedStatusEnum.pending || !bed.bookingId) {
            throw new ConflictException("the bed has no approved booking waiting for move-in");
        }

        const booking = await this.bookingRepo.findOneAndUpdate(
            { _id: bed.bookingId, ownerId: owner._id, status: BookingStatusEnum.approved },
            { status: BookingStatusEnum.movedIn, movedInAt: new Date() }
        );
        if (!booking) {
            throw new ConflictException("the booking is not approved anymore");
        }

        // a whole-property booking holds every bed of the property, they all move in together
        if (booking.isWholeProperty) {
            const bedsCount = booking.bedIds?.length ?? 0;
            const result = await this.bedRepo.updateMany({
                filter: { bookingId: booking._id, status: BedStatusEnum.pending },
                update: { status: BedStatusEnum.occupied },
            });
            if (result.modifiedCount !== bedsCount) {
                await this.bedRepo.updateMany({
                    filter: { bookingId: booking._id, status: BedStatusEnum.occupied },
                    update: { status: BedStatusEnum.pending },
                });
                await this.bookingRepo.findOneAndUpdate(
                    { _id: booking._id },
                    { status: BookingStatusEnum.approved, $unset: { movedInAt: "" } }
                );
                throw new ConflictException("the beds changed, try again");
            }

            await notificationService.notify({
                userId: booking.studentId,
                type: NotificationTypeEnum.booking,
                title: "Move-in confirmed",
                body: `Your move-in for the whole property (${bedsCount} beds) was confirmed. Welcome home!`,
                data: { bookingId: booking._id.toString() },
            });

            return await this.bedRepo.findById(bed._id.toString());
        }

        const updatedBed = await this.bedRepo.findOneAndUpdate(
            { _id: bed._id, status: BedStatusEnum.pending, bookingId: booking._id },
            { status: BedStatusEnum.occupied }
        );
        if (!updatedBed) {
            await this.bookingRepo.findOneAndUpdate(
                { _id: booking._id },
                { status: BookingStatusEnum.approved, $unset: { movedInAt: "" } }
            );
            throw new ConflictException("the bed changed, try again");
        }

        await notificationService.notify({
            userId: booking.studentId,
            type: NotificationTypeEnum.booking,
            title: "Move-in confirmed",
            body: `Your move-in for Bed ${bed.label} was confirmed. Welcome home!`,
            data: { bookingId: booking._id.toString() },
        });

        return updatedBed;
    }

    // occupied bed -> available bed, and the stay is closed
    async confirmMoveOut(bedId: string, owner: UserDoc) {
        const bed = await this.bedRepo.findById(bedId);
        if (!bed) {
            throw new NotFoundException("Bed not found");
        }
        await this.findOwnedProperty(bed.propertyId, owner);

        if (bed.status !== BedStatusEnum.occupied || !bed.bookingId) {
            throw new ConflictException("the bed is not occupied");
        }

        const booking = await this.bookingRepo.findOneAndUpdate(
            { _id: bed.bookingId, ownerId: owner._id, status: BookingStatusEnum.movedIn },
            { status: BookingStatusEnum.movedOut, movedOutAt: new Date() }
        );
        if (!booking) {
            throw new ConflictException("the booking is not active anymore");
        }

        // a whole-property booking: the stay ends for every bed of the property
        if (booking.isWholeProperty) {
            await this.bedRepo.updateMany({
                filter: { bookingId: booking._id, status: BedStatusEnum.occupied },
                update: { status: BedStatusEnum.available, $unset: { tenantId: "", bookingId: "" } },
            });
            // the beds are searchable again
            void aiSyncService.syncProperty(bed.propertyId);

            await notificationService.notify({
                userId: booking.studentId,
                type: NotificationTypeEnum.booking,
                title: "Move-out confirmed",
                body: "Your stay in the whole property was closed. Thank you for staying with us.",
                data: { bookingId: booking._id.toString() },
            });

            return await this.bedRepo.findById(bed._id.toString());
        }

        const updatedBed = await this.bedRepo.findOneAndUpdate(
            { _id: bed._id, status: BedStatusEnum.occupied, bookingId: booking._id },
            { status: BedStatusEnum.available, $unset: { tenantId: "", bookingId: "" } }
        );
        // the bed is searchable again
        void aiSyncService.syncBed(bed._id);

        await notificationService.notify({
            userId: booking.studentId,
            type: NotificationTypeEnum.booking,
            title: "Move-out confirmed",
            body: `Your stay in Bed ${bed.label} was closed. Thank you for staying with us.`,
            data: { bookingId: booking._id.toString() },
        });

        return updatedBed;
    }

    async exportRoster(propertyId: string, owner: UserDoc): Promise<{ fileName: string; csv: string }> {
        const property = await this.findOwnedProperty(propertyId, owner);
        const beds = await this.getBeds(property._id);

        const header = ["Property", "Room", "Bed", "Status", "Tenant", "Email", "Phone", "Booking code", "Move-in date", "Duration (months)", "Price per month"];
        const rows: string[] = [header.map(csvCell).join(",")];

        for (const bed of beds) {
            const roomName = property.rooms.find((room) => room._id.equals(bed.roomId))?.name ?? "";
            const phone = bed.tenantId?.phone ? await Decrypt(bed.tenantId.phone) : "";
            rows.push(
                [
                    property.title,
                    roomName,
                    bed.label,
                    bed.status,
                    bed.tenantId?.fullName ?? "",
                    bed.tenantId?.email ?? "",
                    phone,
                    bed.bookingId?.code ?? "",
                    bed.bookingId?.moveInDate ? bed.bookingId.moveInDate.toISOString().slice(0, 10) : "",
                    bed.bookingId?.durationMonths ?? "",
                    bed.price,
                ].map(csvCell).join(",")
            );
        }

        return { fileName: `roster-${property._id.toString()}.csv`, csv: rows.join("\n") };
    }
}

export default new OccupancyService();
