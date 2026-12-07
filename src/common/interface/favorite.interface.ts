import mongoose from "mongoose";

export interface Ifavorite {
    userId: mongoose.Types.ObjectId;
    propertyId: mongoose.Types.ObjectId;
    createdAt: Date;
}
