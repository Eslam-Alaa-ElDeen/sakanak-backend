import { randomUUID } from "node:crypto";
import aiSyncService from "../../common/service/ai-sync.service.js";
import { HydratedDocument, QueryFilter, Types } from "mongoose";
import { PropertyRepo } from "../../DB/repositories/property.repo.js";
import { BedRepo } from "../../DB/repositories/bed.repo.js";
import { BookingRepo } from "../../DB/repositories/booking.repo.js";
import { FavoriteRepo } from "../../DB/repositories/favorite.repo.js";
import { UserRepo } from "../../DB/repositories/user.repo.js";
import { Ibed, Iproperty, Iuser } from "../../common/interface";
import {
    AmenityEnum,
    BedStatusEnum,
    BookingStatusEnum,
    GenderPolicyEnum,
    HouseRuleEnum,
    NotificationTypeEnum,
    PropertySortEnum,
    PropertyStatusEnum,
    PropertyTypeEnum,
    RoleEnum,
    UniversityEnum,
    escapeRegex,
    AssistantDocumentTypeEnum,
} from "../../common/utils/index.js";
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException
} from "../../common/exception/app.exception.js";
import { cloudInstance, CloudService } from "../../common/service/s3.service.js";
import { Decrypt } from "../../common/security/encryption.security.js";
import userService from "../user/user.service.js";
import notificationService from "../notification/notification.service.js";

const MAX_PHOTOS = 10;
const MIN_PHOTOS_TO_SUBMIT = 3;
const MAX_ROOMS = 10;
const MAX_BEDS = 30;
const OCCUPANCY_TARGET = 85;
const NEW_LISTING_DAYS = 7;

const UNIVERSITY_NAMES: Record<UniversityEnum, string> = {
    // Damanhour University
    [UniversityEnum.du_coll]: "Damanhour University Colleges Complex",
    [UniversityEnum.du_nati]: "Damanhour National University",
    [UniversityEnum.du_nuba]: "Damanhour University - Nubaria Branch",

    // Major Egyptian Universities
    [UniversityEnum.cairo_univ]: "Cairo University",
    [UniversityEnum.ain_shams]: "Ain Shams University",
    [UniversityEnum.alex_univ]: "Alexandria University",
    [UniversityEnum.mansoura_univ]: "Mansoura University",
    [UniversityEnum.tanta_univ]: "Tanta University",
    [UniversityEnum.zagazig_univ]: "Zagazig University",
    [UniversityEnum.assiut_univ]: "Assiut University",
    [UniversityEnum.menoufia_univ]: "Menoufia University",
    [UniversityEnum.benha_univ]: "Benha University",
    [UniversityEnum.helwan_univ]: "Helwan University",
    [UniversityEnum.suez_canal]: "Suez Canal University",
    [UniversityEnum.minia_univ]: "Minia University",
    [UniversityEnum.fayoum_univ]: "Fayoum University",
    [UniversityEnum.beni_suef]: "Beni-Suef University",
    [UniversityEnum.sohag_univ]: "Sohag University",
    [UniversityEnum.aswan_univ]: "Aswan University",
    [UniversityEnum.port_said]: "Port Said University",
    [UniversityEnum.suez_univ]: "Suez University",
    [UniversityEnum.damietta_univ]: "Damietta University",
    [UniversityEnum.kafr_el_sheikh]: "Kafr El-Sheikh University",
    [UniversityEnum.sadat_city]: "University of Sadat City",
    [UniversityEnum.matrouh_univ]: "Matrouh University",
    [UniversityEnum.new_valley]: "New Valley University",
    [UniversityEnum.luxor_univ]: "Luxor University",
    [UniversityEnum.south_valley]: "South Valley University",
    [UniversityEnum.arish_univ]: "Arish University",

    // Fallback
    [UniversityEnum.other]: "Other University",
};

type PropertyDoc = HydratedDocument<Iproperty>;
type UserDoc = HydratedDocument<Iuser>;

interface IExploreQuery {
    search?: string;
    areas?: string[];
    university?: UniversityEnum;
    minPrice?: number;
    maxPrice?: number;
    bedrooms?: number;
    capacity?: number;
    type?: PropertyTypeEnum;
    amenities?: AmenityEnum[];
    sort: PropertySortEnum;
    page?: number;
    limit?: number;
}

class PropertyService {
    private readonly propertyRepo = new PropertyRepo();
    private readonly bedRepo = new BedRepo();
    private readonly bookingRepo = new BookingRepo();
    private readonly favoriteRepo = new FavoriteRepo();
    private readonly userRepo = new UserRepo();
    private readonly cloudService: CloudService = cloudInstance;

    constructor() {}

    // ---------- helpers ----------

    // bed labels are A, B, C ... and always pick the first label that is not used in the property
    private nextLabels(used: string[], count: number): string[] {
        const taken = new Set(used);
        const labels: string[] = [];
        let index = 0;
        while (labels.length < count) {
            const letter = String.fromCharCode(65 + (index % 26));
            const label = index < 26 ? letter : `${letter}${Math.floor(index / 26)}`;
            index++;
            if (taken.has(label)) continue;
            taken.add(label);
            labels.push(label);
        }
        return labels;
    }

    // the exact point is private, others only get a point rounded to ~100m
    private approxLocation(property: PropertyDoc) {
        const coordinates = property.location?.coordinates;
        if (!coordinates || coordinates.length !== 2) return null;
        const [lng, lat] = coordinates as [number, number];
        return { lat: Number(lat.toFixed(3)), lng: Number(lng.toFixed(3)) };
    }

    private exactLocation(property: PropertyDoc) {
        const coordinates = property.location?.coordinates;
        if (!coordinates || coordinates.length !== 2) return null;
        const [lng, lat] = coordinates as [number, number];
        return { lat, lng };
    }

    private async findOwned(propertyId: string, user: UserDoc): Promise<PropertyDoc> {
        const property = await this.propertyRepo.findOne({
            _id: propertyId,
            owner: user._id,
            status: { $ne: PropertyStatusEnum.archived },
        });
        if (!property) {
            throw new NotFoundException("Invalid Property Id or Not Authorized");
        }
        return property;
    }

    private assertEditable(property: PropertyDoc): void {
        if (property.status === PropertyStatusEnum.underReview) {
            throw new ConflictException("the property is under review and cannot be edited now");
        }
    }

    private async syncCounters(propertyId: Types.ObjectId | string): Promise<void> {
        const property = await this.propertyRepo.findById(propertyId.toString());
        if (!property) return;
        const bedsTotal = await this.bedRepo.countDocuments({ propertyId: property._id });
        await this.propertyRepo.updateOne({
            filter: { _id: property._id },
            update: { $set: { bedsTotal, bedrooms: property.rooms.length } },
        });
    }

    private groupBeds(beds: HydratedDocument<Ibed>[]) {
        const map = new Map<string, { total: number; available: number }>();
        for (const bed of beds) {
            const key = bed.propertyId.toString();
            const current = map.get(key) ?? { total: 0, available: 0 };
            current.total++;
            if (bed.status === BedStatusEnum.available) current.available++;
            map.set(key, current);
        }
        return map;
    }

    // one query for the beds and one for the favorites of the whole page (no N+1)
    async formatCards(properties: PropertyDoc[], user: UserDoc) {
        const ids = properties.map((property) => property._id);
        const [beds, favorites] = await Promise.all([
            this.bedRepo.find({ propertyId: { $in: ids } }),
            this.favoriteRepo.find({ userId: user._id, propertyId: { $in: ids } }),
        ]);

        const bedsMap = this.groupBeds(beds);
        const favoriteIds = new Set(favorites.map((favorite) => favorite.propertyId.toString()));
        const newAfter = Date.now() - NEW_LISTING_DAYS * 24 * 60 * 60 * 1000;

        return properties.map((property) => ({
            _id: property._id,
            title: property.title,
            type: property.type,
            price: property.price,
            status: property.status,
            university: property.university ?? null,
            area: property.area ?? null,
            city: property.city ?? null,
            distanceMinutes: property.distanceMinutes ?? null,
            bedrooms: property.bedrooms,
            bedsTotal: property.bedsTotal,
            bedsAvailable: bedsMap.get(property._id.toString())?.available ?? 0,
            amenities: property.amenities,
            cover: property.photos[0] ?? null,
            isVerified: !!property.verifiedAt,
            isNew: property.createdAt.getTime() > newAfter,
            isFavorite: favoriteIds.has(property._id.toString()),
            approxLocation: this.approxLocation(property),
        }));
    }

    // ---------- listing wizard (owner) ----------

    async create(
        { title, type, price }: { title: string; type: PropertyTypeEnum; price: number },
        user: UserDoc
    ) {
        return await this.propertyRepo.create({
            data: {
                owner: user._id,
                folderId: randomUUID(),
                title,
                type,
                price,
                status: PropertyStatusEnum.draft,
            },
        });
    }

    async update(
        propertyId: string,
        body: {
            title?: string;
            type?: PropertyTypeEnum;
            price?: number;
            description?: string;
            university?: UniversityEnum;
            area?: string;
            city?: string;
            distanceMinutes?: number;
            address?: string;
            location?: { lat: number; lng: number };
            genderPolicy?: GenderPolicyEnum;
            bathrooms?: number;
            amenities?: AmenityEnum[];
            houseRules?: HouseRuleEnum[];
            quietHoursFrom?: string;
        },
        user: UserDoc
    ) {
        const property = await this.findOwned(propertyId, user);
        this.assertEditable(property);

        const { location, ...fields } = body;
        const set: Record<string, unknown> = { ...fields };
        if (location) {
            // GeoJSON is [lng, lat]
            set.location = { type: "Point", coordinates: [location.lng, location.lat] };
        }

        const updated = await this.propertyRepo.findOneAndUpdate(
            {
                _id: property._id,
                owner: user._id,
                status: { $in: [PropertyStatusEnum.draft, PropertyStatusEnum.rejected, PropertyStatusEnum.active] },
            },
            { $set: set }
        );
        if (!updated) {
            throw new ConflictException("the property cannot be edited now");
        }
        // the AI index only holds active properties (a draft is never in it)
        if (updated.status === PropertyStatusEnum.active) void aiSyncService.syncProperty(updated._id);
        return updated;
    }

    async addRoom(
        propertyId: string,
        body: { name: string; label?: string; beds: { price: number; label?: string }[] },
        user: UserDoc
    ) {
        const property = await this.findOwned(propertyId, user);
        this.assertEditable(property);

        if (property.rooms.length >= MAX_ROOMS) {
            throw new BadRequestException(`a property cannot have more than ${MAX_ROOMS} rooms`);
        }
        if (property.bedsTotal + body.beds.length > MAX_BEDS) {
            throw new BadRequestException(`a property cannot have more than ${MAX_BEDS} beds`);
        }

        const existingBeds = await this.bedRepo.find({ propertyId: property._id });
        const labels = this.nextLabels(existingBeds.map((bed) => bed.label), body.beds.length);

        const roomId = new Types.ObjectId();
        const beds = await this.bedRepo.create({
            data: body.beds.map((bed, index) => ({
                propertyId: property._id,
                roomId,
                label: bed.label ?? labels[index]!,
                price: bed.price,
            })),
        });

        const updated = await this.propertyRepo.findOneAndUpdate(
            { _id: property._id, owner: user._id, status: { $ne: PropertyStatusEnum.underReview } },
            { $push: { rooms: { _id: roomId, name: body.name, ...(body.label ? { label: body.label } : {}) } } }
        );
        if (!updated) {
            await this.bedRepo.deleteMany({ filter: { roomId } });
            throw new ConflictException("the property cannot be edited now");
        }

        await this.syncCounters(property._id);
        if (updated.status === PropertyStatusEnum.active) void aiSyncService.syncProperty(property._id);
        return { room: updated.rooms.find((room) => room._id.equals(roomId)), beds };
    }

    async deleteRoom(propertyId: string, roomId: string, user: UserDoc) {
        const property = await this.findOwned(propertyId, user);
        this.assertEditable(property);

        if (!property.rooms.some((room) => room._id.equals(roomId))) {
            throw new NotFoundException("Room not found");
        }

        const beds = await this.bedRepo.find({ propertyId: property._id, roomId: new Types.ObjectId(roomId) });
        if (beds.some((bed) => bed.status !== BedStatusEnum.available)) {
            throw new ConflictException("a bed in this room is reserved or occupied");
        }
        if (property.status === PropertyStatusEnum.active && property.bedsTotal - beds.length < 1) {
            throw new ConflictException("an active property needs at least one bed");
        }

        const result = await this.bedRepo.deleteMany({
            filter: { propertyId: property._id, roomId: new Types.ObjectId(roomId), status: BedStatusEnum.available },
        });
        if (result.deletedCount !== beds.length) {
            await this.syncCounters(property._id);
            throw new ConflictException("a bed in this room was just reserved, try again");
        }

        await this.propertyRepo.updateOne({
            filter: { _id: property._id },
            update: { $pull: { rooms: { _id: new Types.ObjectId(roomId) } } },
        });
        await this.syncCounters(property._id);
        if (property.status === PropertyStatusEnum.active) void aiSyncService.removeDocuments(AssistantDocumentTypeEnum.bed, beds.map((bed) => bed._id));
    }

    async addBed(
        propertyId: string,
        roomId: string,
        body: { price: number; label?: string },
        user: UserDoc
    ) {
        const property = await this.findOwned(propertyId, user);
        this.assertEditable(property);

        if (!property.rooms.some((room) => room._id.equals(roomId))) {
            throw new NotFoundException("Room not found");
        }
        if (property.bedsTotal >= MAX_BEDS) {
            throw new BadRequestException(`a property cannot have more than ${MAX_BEDS} beds`);
        }

        const existingBeds = await this.bedRepo.find({ propertyId: property._id });
        const labels = this.nextLabels(existingBeds.map((bed) => bed.label), 1);

        const bed = await this.bedRepo.create({
            data: {
                propertyId: property._id,
                roomId: new Types.ObjectId(roomId),
                label: body.label ?? labels[0]!,
                price: body.price,
            },
        });

        await this.syncCounters(property._id);
        if (property.status === PropertyStatusEnum.active) void aiSyncService.syncBed(bed._id);
        return bed;
    }

    async updateBed(propertyId: string, bedId: string, { price }: { price: number }, user: UserDoc) {
        const property = await this.findOwned(propertyId, user);

        const bed = await this.bedRepo.findOneAndUpdate(
            { _id: bedId, propertyId: property._id, status: BedStatusEnum.available },
            { price }
        );
        if (!bed) {
            throw new ConflictException("bed not found or it is reserved / occupied");
        }
        if (property.status === PropertyStatusEnum.active) void aiSyncService.syncBed(bed._id);
        return bed;
    }

    async deleteBed(propertyId: string, bedId: string, user: UserDoc) {
        const property = await this.findOwned(propertyId, user);
        this.assertEditable(property);

        if (property.status === PropertyStatusEnum.active && property.bedsTotal <= 1) {
            throw new ConflictException("an active property needs at least one bed");
        }

        const bed = await this.bedRepo.findOneAndDelete({
            _id: bedId,
            propertyId: property._id,
            status: BedStatusEnum.available,
        });
        if (!bed) {
            throw new ConflictException("bed not found or it is reserved / occupied");
        }

        await this.syncCounters(property._id);
        if (property.status === PropertyStatusEnum.active) void aiSyncService.removeDocuments(AssistantDocumentTypeEnum.bed, [bed._id]);
    }

    async uploadPhotos(propertyId: string, files: Express.Multer.File[] | undefined, user: UserDoc) {
        if (!files?.length) {
            throw new BadRequestException("photos are required");
        }

        const property = await this.findOwned(propertyId, user);
        this.assertEditable(property);

        if (property.photos.length + files.length > MAX_PHOTOS) {
            throw new BadRequestException(`a property can have ${MAX_PHOTOS} photos at most`);
        }

        const keys = await this.cloudService.uploadAssets({
            files,
            path: `Property/${property.folderId}`,
        });

        try {
            const updated = await this.propertyRepo.findOneAndUpdate(
                { _id: property._id, owner: user._id, status: { $ne: PropertyStatusEnum.underReview } },
                { $push: { photos: { $each: keys } } }
            );
            if (!updated) {
                throw new ConflictException("the property cannot be edited now");
            }
            return updated.photos;
        } catch (error) {
            await this.cloudService.deleteAssets({ Keys: keys }).catch(() => null);
            throw error;
        }
    }

    async deletePhotos(propertyId: string, { keys }: { keys: string[] }, user: UserDoc) {
        const property = await this.findOwned(propertyId, user);
        this.assertEditable(property);

        const toDelete = keys.filter((key) => property.photos.includes(key));
        if (!toDelete.length) {
            throw new BadRequestException("none of the keys belongs to this property");
        }
        if (
            property.status === PropertyStatusEnum.active &&
            property.photos.length - toDelete.length < MIN_PHOTOS_TO_SUBMIT
        ) {
            throw new ConflictException(`an active property needs at least ${MIN_PHOTOS_TO_SUBMIT} photos`);
        }

        const updated = await this.propertyRepo.findOneAndUpdate(
            { _id: property._id, owner: user._id },
            { $pull: { photos: { $in: toDelete } } }
        );
        await this.cloudService.deleteAssets({ Keys: toDelete }).catch(() => null);
        return updated?.photos ?? [];
    }

    async submit(propertyId: string, user: UserDoc) {
        const property = await this.findOwned(propertyId, user);

        if (![PropertyStatusEnum.draft, PropertyStatusEnum.rejected].includes(property.status)) {
            throw new ConflictException("only a draft or a rejected property can be submitted");
        }

        const missing: string[] = [];
        if (!property.university) missing.push("university");
        if (!property.area) missing.push("area");
        if (!property.city) missing.push("city");
        if (!property.address) missing.push("address");
        if (!property.location) missing.push("location");
        if (property.rooms.length < 1 || property.bedsTotal < 1) missing.push("at least one room with one bed");
        if (property.photos.length < MIN_PHOTOS_TO_SUBMIT) missing.push(`at least ${MIN_PHOTOS_TO_SUBMIT} photos`);

        if (missing.length) {
            throw new BadRequestException(`Listing is incomplete: ${missing.join(", ")}`, missing);
        }

        const updated = await this.propertyRepo.findOneAndUpdate(
            {
                _id: property._id,
                owner: user._id,
                status: { $in: [PropertyStatusEnum.draft, PropertyStatusEnum.rejected] },
            },
            { status: PropertyStatusEnum.underReview, $unset: { rejectReason: "" } }
        );
        if (!updated) {
            throw new ConflictException("the property status changed, try again");
        }
        return updated;
    }

    async remove(propertyId: string, user: UserDoc) {
        const property = await this.findOwned(propertyId, user);

        const liveBookings = await this.bookingRepo.countDocuments({
            propertyId: property._id,
            status: { $in: [BookingStatusEnum.pending, BookingStatusEnum.approved, BookingStatusEnum.movedIn] },
        });
        if (liveBookings > 0) {
            throw new ConflictException("the property has pending, approved or active bookings");
        }

        // only an active property is in the AI index, its beds are read before they are deleted
        const wasActive = property.status === PropertyStatusEnum.active;
        const bedIds = wasActive ? (await this.bedRepo.find({ propertyId: property._id })).map((bed) => bed._id) : [];

        const history = await this.bookingRepo.countDocuments({ propertyId: property._id });
        if (history > 0) {
            // keep the booking history, just hide the listing
            await this.propertyRepo.updateOne({
                filter: { _id: property._id },
                update: { status: PropertyStatusEnum.archived },
            });
        } else {
            await this.bedRepo.deleteMany({ filter: { propertyId: property._id } });
            await this.propertyRepo.deleteOne({ filter: { _id: property._id } });
            await this.cloudService
                .deleteFolderByPrefix({ Prefix: `Property/${property.folderId}` })
                .catch(() => null);
        }
        await this.favoriteRepo.deleteMany({ filter: { propertyId: property._id } });

        if (wasActive) {
            void aiSyncService.removeDocuments(AssistantDocumentTypeEnum.apartment, [property._id]);
            void aiSyncService.removeDocuments(AssistantDocumentTypeEnum.bed, bedIds);
        }
    }

    // ---------- admin review ----------

    async reviewQueue({ page, limit }: { page?: number; limit?: number }) {
        return await this.propertyRepo.paginate(
            // only a submitted listing can be reviewed, a draft is still incomplete
            { status: PropertyStatusEnum.underReview },
            {
                page: page ?? 1,
                limit: limit ?? 10,
                sort: { updatedAt: 1 },
                populate: { path: "owner", select: "fullName email image verifiedAt" },
            }
        );
    }

    async review(
        propertyId: string,
        { decision, reason }: { decision: "approve" | "reject"; reason?: string }
    ) {
        const approve = decision === "approve";
        const property = await this.propertyRepo.findOneAndUpdate(
            { _id: propertyId, status: PropertyStatusEnum.underReview },
            approve
                ? { status: PropertyStatusEnum.active, verifiedAt: new Date(), $unset: { rejectReason: "" } }
                : { status: PropertyStatusEnum.rejected, rejectReason: reason }
        );
        if (!property) {
            throw new NotFoundException("Property not found or not under review");
        }

        // approved = it becomes searchable by the assistant
        if (approve) void aiSyncService.syncProperty(property._id);

        await notificationService.notify({
            userId: property.owner,
            type: NotificationTypeEnum.property,
            title: approve ? "Listing verified" : "Listing rejected",
            body: approve
                ? `${property.title} is now live and visible to students.`
                : `${property.title} was rejected: ${reason}`,
            data: { propertyId: property._id.toString() },
        });

        return { _id: property._id, status: property.status };
    }

    // hard delete by the admin: the property, its rooms, all its beds, photos, favorites and AI documents.
    // Live bookings (pending / approved / moved in) are cancelled and their students are notified,
    // the booking documents themselves stay as history for the student and the owner.
    async adminRemove(propertyId: string, { reason }: { reason?: string }) {
        const property = await this.propertyRepo.findById(propertyId);
        if (!property) {
            throw new NotFoundException("Property not found");
        }

        const liveStatuses = [BookingStatusEnum.pending, BookingStatusEnum.approved, BookingStatusEnum.movedIn];
        const [beds, liveBookings] = await Promise.all([
            this.bedRepo.find({ propertyId: property._id }),
            this.bookingRepo.find({ propertyId: property._id, status: { $in: liveStatuses } }),
        ]);

        const cancelReason = reason ?? "The listing was removed by the admin";
        if (liveBookings.length) {
            await this.bookingRepo.updateMany({
                filter: { _id: { $in: liveBookings.map((booking) => booking._id) }, status: { $in: liveStatuses } },
                update: { status: BookingStatusEnum.cancelled, rejectReason: cancelReason },
            });
        }

        // rooms live inside the property document, so deleting it deletes the rooms
        await this.bedRepo.deleteMany({ filter: { propertyId: property._id } });
        await this.propertyRepo.deleteOne({ filter: { _id: property._id } });
        await this.favoriteRepo.deleteMany({ filter: { propertyId: property._id } });
        await this.cloudService
            .deleteFolderByPrefix({ Prefix: `Property/${property.folderId}` })
            .catch(() => null);

        void aiSyncService.removeDocuments(AssistantDocumentTypeEnum.apartment, [property._id]);
        void aiSyncService.removeDocuments(AssistantDocumentTypeEnum.bed, beds.map((bed) => bed._id));

        await Promise.all([
            notificationService.notify({
                userId: property.owner,
                type: NotificationTypeEnum.property,
                title: "Listing removed",
                body: `${property.title} was removed by the admin: ${cancelReason}`,
                data: { propertyId: property._id.toString() },
            }),
            ...liveBookings.map((booking) =>
                notificationService.notify({
                    userId: booking.studentId,
                    type: NotificationTypeEnum.booking,
                    title: "Booking cancelled",
                    body: `Your booking ${booking.code} in ${property.title} was cancelled because the listing was removed.`,
                    data: { bookingId: booking._id.toString() },
                })
            ),
        ]);

        return {
            _id: property._id,
            roomsDeleted: property.rooms.length,
            bedsDeleted: beds.length,
            bookingsCancelled: liveBookings.length,
        };
    }

    // ---------- student browsing ----------

    async explore(query: IExploreQuery, user: UserDoc) {
        const filter: QueryFilter<Iproperty> = { status: PropertyStatusEnum.active };

        if (query.areas?.length) {
            filter.area = { $in: query.areas.map((area) => new RegExp(`^${escapeRegex(area)}$`, "i")) };
        }
        if (query.university) filter.university = query.university;
        if (query.minPrice !== undefined || query.maxPrice !== undefined) {
            filter.price = {
                ...(query.minPrice !== undefined ? { $gte: query.minPrice } : {}),
                ...(query.maxPrice !== undefined ? { $lte: query.maxPrice } : {}),
            };
        }
        if (query.bedrooms) filter.bedrooms = { $gte: query.bedrooms };
        if (query.capacity) filter.bedsTotal = { $gte: query.capacity };
        if (query.type) filter.type = query.type;
        if (query.amenities?.length) filter.amenities = { $all: query.amenities };

        if (query.search) {
            const regex = { $regex: escapeRegex(query.search), $options: "i" };
            const universities = (Object.entries(UNIVERSITY_NAMES) as [UniversityEnum, string][])
                .filter(([, name]) => name.toLowerCase().includes(query.search!.toLowerCase()))
                .map(([key]) => ({ university: key }));
            filter.$or = [{ title: regex }, { area: regex }, { city: regex }, ...universities];
        }

        const sortMap: Record<PropertySortEnum, Record<string, 1 | -1>> = {
            [PropertySortEnum.recommended]: { verifiedAt: -1, createdAt: -1 },
            [PropertySortEnum.newest]: { createdAt: -1 },
            [PropertySortEnum.priceAsc]: { price: 1 },
            [PropertySortEnum.priceDesc]: { price: -1 },
        };

        const { dataInfo, data } = await this.propertyRepo.paginate(filter, {
            page: query.page ?? 1,
            limit: query.limit ?? 10,
            sort: sortMap[query.sort],
        });

        return { dataInfo, data: await this.formatCards(data, user) };
    }

    async recommended({ limit }: { limit?: number }, user: UserDoc) {
        const base: QueryFilter<Iproperty> = { status: PropertyStatusEnum.active };
        const options = { page: 1, limit: limit ?? 6, sort: { verifiedAt: -1, createdAt: -1 } as Record<string, 1 | -1> };

        let result = user.university
            ? await this.propertyRepo.paginate({ ...base, university: user.university }, options)
            : await this.propertyRepo.paginate(base, options);

        // nothing near the student's university yet, so we show the latest listings
        if (user.university && result.data.length === 0) {
            result = await this.propertyRepo.paginate(base, options);
        }

        return await this.formatCards(result.data, user);
    }

    async recent({ limit }: { limit?: number }, user: UserDoc) {
        const { data } = await this.propertyRepo.paginate(
            { status: PropertyStatusEnum.active },
            { page: 1, limit: limit ?? 6, sort: { createdAt: -1 } }
        );
        return await this.formatCards(data, user);
    }

    async details(propertyId: string, user: UserDoc) {
        const property = await this.propertyRepo.findById(propertyId);
        if (!property || property.status === PropertyStatusEnum.archived) {
            throw new NotFoundException("Property not found");
        }

        const isOwner = property.owner.equals(user._id);
        const isAdmin = user.role === RoleEnum.admin;

        if (!isOwner && !isAdmin && property.status !== PropertyStatusEnum.active) {
            throw new NotFoundException("Property not found");
        }

        const [beds, owner, favorite, approvedBooking, ownerResponseRate, liveRequest] = await Promise.all([
            this.bedRepo.find({ propertyId: property._id }, { sort: { label: 1 } }),
            this.userRepo.findById(property.owner.toString()),
            this.favoriteRepo.findOne({ userId: user._id, propertyId: property._id }),
            this.bookingRepo.findOne({
                studentId: user._id,
                propertyId: property._id,
                status: { $in: [BookingStatusEnum.approved, BookingStatusEnum.movedIn] },
            }),
            userService.responseRate(property.owner),
            this.bookingRepo.findOne({
                studentId: user._id,
                propertyId: property._id,
                status: { $in: [BookingStatusEnum.pending, BookingStatusEnum.approved, BookingStatusEnum.movedIn] },
            }),
        ]);

        // the "book the whole property" button: every bed is free and the student has no request here yet
        const allBedsAvailable = beds.length > 0 && beds.every((bed) => bed.status === BedStatusEnum.available);
        const genderAllowed =
            property.genderPolicy === GenderPolicyEnum.any ||
            !user.gender ||
            (user.gender as string) === (property.genderPolicy as string);
        const wholeProperty = {
            canBook:
                user.role === RoleEnum.student &&
                !isOwner &&
                property.status === PropertyStatusEnum.active &&
                allBedsAvailable &&
                genderAllowed &&
                !liveRequest,
            bedsCount: beds.length,
            pricePerMonth: beds.reduce((sum, bed) => sum + bed.price, 0),
        };

        // exact address / location / owner phone are revealed only after the owner approves the student
        const hasAccess = isOwner || isAdmin || !!approvedBooking;
        const ownerPhone =
            approvedBooking && owner?.phone ? await Decrypt(owner.phone) : null;

        const rooms = property.rooms.map((room) => ({
            _id: room._id,
            name: room.name,
            label: room.label ?? null,
            beds: beds
                .filter((bed) => bed.roomId.equals(room._id))
                .map((bed) => ({
                    _id: bed._id,
                    label: bed.label,
                    price: bed.price,
                    isAvailable: bed.status === BedStatusEnum.available,
                })),
        }));

        return {
            _id: property._id,
            title: property.title,
            description: property.description ?? null,
            type: property.type,
            price: property.price,
            status: property.status,
            rejectReason: isOwner ? property.rejectReason ?? null : null,
            university: property.university ?? null,
            area: property.area ?? null,
            city: property.city ?? null,
            distanceMinutes: property.distanceMinutes ?? null,
            genderPolicy: property.genderPolicy,
            bathrooms: property.bathrooms,
            bedrooms: property.bedrooms,
            bedsTotal: property.bedsTotal,
            bedsAvailable: beds.filter((bed) => bed.status === BedStatusEnum.available).length,
            amenities: property.amenities,
            houseRules: property.houseRules,
            quietHoursFrom: property.quietHoursFrom ?? null,
            photos: property.photos,
            isVerified: !!property.verifiedAt,
            isFavorite: !!favorite,
            wholeProperty,
            rooms,
            address: hasAccess ? property.address ?? null : null,
            location: hasAccess ? this.exactLocation(property) : this.approxLocation(property),
            owner: {
                _id: property.owner,
                fullName: owner?.fullName ?? null,
                image: owner?.image ?? null,
                isVerified: !!owner?.verifiedAt,
                responseRate: ownerResponseRate,
                phone: ownerPhone,
            },
        };
    }

    // ---------- owner portfolio ----------

    async mine(
        { status, page, limit }: { status?: PropertyStatusEnum; page?: number; limit?: number },
        user: UserDoc
    ) {
        const [{ dataInfo, data }, all] = await Promise.all([
            this.propertyRepo.paginate(
                { owner: user._id, status: status ?? { $ne: PropertyStatusEnum.archived } },
                { page: page ?? 1, limit: limit ?? 10, sort: { updatedAt: -1 } }
            ),
            this.propertyRepo.find({ owner: user._id, status: { $ne: PropertyStatusEnum.archived } }),
        ]);

        const beds = await this.bedRepo.find({ propertyId: { $in: all.map((property) => property._id) } });

        const counts = {
            all: all.length,
            active: all.filter((property) => property.status === PropertyStatusEnum.active).length,
            underReview: all.filter((property) => property.status === PropertyStatusEnum.underReview).length,
            draft: all.filter((property) => property.status === PropertyStatusEnum.draft).length,
            rejected: all.filter((property) => property.status === PropertyStatusEnum.rejected).length,
        };

        const summary = {
            totalListings: all.length,
            bedsTotal: beds.length,
            bedsAvailable: beds.filter((bed) => bed.status === BedStatusEnum.available).length,
            estMonthlyRevenue: beds
                .filter((bed) => bed.status === BedStatusEnum.occupied)
                .reduce((sum, bed) => sum + bed.price, 0),
        };

        return { summary, counts, dataInfo, data: await this.formatCards(data, user) };
    }

    async dashboard(user: UserDoc) {
        const properties = await this.propertyRepo.find({
            owner: user._id,
            status: { $ne: PropertyStatusEnum.archived },
        });
        const active = properties.filter((property) => property.status === PropertyStatusEnum.active);

        const [beds, pendingRequests, recentBookings] = await Promise.all([
            this.bedRepo.find({ propertyId: { $in: active.map((property) => property._id) } }),
            this.bookingRepo.countDocuments({ ownerId: user._id, status: BookingStatusEnum.pending }),
            this.bookingRepo.paginate(
                { ownerId: user._id },
                {
                    page: 1,
                    limit: 5,
                    sort: { updatedAt: -1 },
                    populate: [
                        { path: "studentId", select: "fullName" },
                        { path: "propertyId", select: "title" },
                        { path: "bedId", select: "label" },
                    ],
                }
            ),
        ]);

        const occupied = beds.filter((bed) => bed.status === BedStatusEnum.occupied).length;
        const pending = beds.filter((bed) => bed.status === BedStatusEnum.pending).length;
        const available = beds.filter((bed) => bed.status === BedStatusEnum.available).length;

        const bookingText: Record<BookingStatusEnum, string> = {
            [BookingStatusEnum.pending]: "requested",
            [BookingStatusEnum.approved]: "was approved for",
            [BookingStatusEnum.rejected]: "was rejected for",
            [BookingStatusEnum.cancelled]: "cancelled the request for",
            [BookingStatusEnum.movedIn]: "moved in to",
            [BookingStatusEnum.movedOut]: "moved out of",
        };

        const bookingActivity = recentBookings.data.map((booking) => {
            const populated = booking as unknown as {
                _id: Types.ObjectId;
                status: BookingStatusEnum;
                updatedAt: Date;
                isWholeProperty?: boolean;
                studentId?: { fullName?: string };
                propertyId?: { title?: string };
                bedId?: { label?: string };
            };
            return {
                type: "booking",
                bookingId: populated._id,
                status: populated.status,
                message: `${populated.studentId?.fullName ?? "A student"} ${bookingText[populated.status]} ${
                    populated.isWholeProperty ? "the whole property" : `Bed ${populated.bedId?.label ?? ""} in`
                } ${populated.propertyId?.title ?? "your property"}`,
                createdAt: populated.updatedAt,
            };
        });

        const verifiedActivity = properties
            .filter((property) => property.verifiedAt)
            .map((property) => ({
                type: "property",
                propertyId: property._id,
                message: `${property.title} was verified`,
                createdAt: property.verifiedAt as Date,
            }));

        const recentActivity = [...bookingActivity, ...verifiedActivity]
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .slice(0, 5);

        return {
            properties: { total: properties.length, active: active.length },
            beds: { total: beds.length, available, pending, occupied },
            pendingRequests,
            occupancyRate: beds.length ? Math.round((occupied / beds.length) * 1000) / 10 : 0,
            occupancyTarget: OCCUPANCY_TARGET,
            recentActivity,
        };
    }
}

export default new PropertyService();
