import { HydratedDocument } from "mongoose";
import { FavoriteRepo } from "../../DB/repositories/favorite.repo.js";
import { PropertyRepo } from "../../DB/repositories/property.repo.js";
import { Iproperty, Iuser } from "../../common/interface";
import { PropertyStatusEnum } from "../../common/utils/index.js";
import { NotFoundException } from "../../common/exception/app.exception.js";
import propertyService from "../property/property.service.js";

class FavoriteService {
    private readonly favoriteRepo = new FavoriteRepo();
    private readonly propertyRepo = new PropertyRepo();

    constructor() {}

    // idempotent: saving twice keeps one record
    async add(propertyId: string, user: HydratedDocument<Iuser>) {
        const property = await this.propertyRepo.findOne({
            _id: propertyId,
            status: PropertyStatusEnum.active,
        });
        if (!property) {
            throw new NotFoundException("Property not found");
        }

        await this.favoriteRepo.updateOne({
            filter: { userId: user._id, propertyId: property._id },
            update: { $setOnInsert: { userId: user._id, propertyId: property._id } },
            options: { upsert: true },
        });

        return { propertyId: property._id, isFavorite: true };
    }

    async remove(propertyId: string, user: HydratedDocument<Iuser>) {
        await this.favoriteRepo.deleteOne({ filter: { userId: user._id, propertyId } });
        return { propertyId, isFavorite: false };
    }

    async list({ page, limit }: { page?: number; limit?: number }, user: HydratedDocument<Iuser>) {
        const { dataInfo, data } = await this.favoriteRepo.paginate(
            { userId: user._id },
            {
                page: page ?? 1,
                limit: limit ?? 10,
                sort: { createdAt: -1 },
                populate: { path: "propertyId" },
            }
        );

        // listings that were archived or taken down are hidden from the saved list
        const properties = data
            .map((favorite) => favorite.propertyId as unknown as HydratedDocument<Iproperty> | null)
            .filter(
                (property): property is HydratedDocument<Iproperty> =>
                    !!property && property.status === PropertyStatusEnum.active
            );

        return { dataInfo, data: await propertyService.formatCards(properties, user) };
    }
}

export default new FavoriteService();
