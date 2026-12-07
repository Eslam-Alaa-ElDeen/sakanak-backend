import mongoose from "mongoose";
import { Ifavorite } from "../../common/interface";


const favoriteSchema = new mongoose.Schema<Ifavorite>(
    {
        userId: {
            type: mongoose.Types.ObjectId,
            ref: "User",
            required: true,
        },
        propertyId: {
            type: mongoose.Types.ObjectId,
            ref: "Property",
            required: true,
        },
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
        strict: true,
        strictQuery: true,
    }
);

favoriteSchema.index({ userId: 1, propertyId: 1 }, { unique: true });


export const favoriteModel =
    mongoose.models.Favorite || mongoose.model<Ifavorite>("Favorite", favoriteSchema);
