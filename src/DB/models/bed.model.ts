import mongoose from "mongoose";
import { Ibed } from "../../common/interface";
import { BedStatusEnum } from "../../common/utils/index.js";


const bedSchema = new mongoose.Schema<Ibed>(
    {
        propertyId: {
            type: mongoose.Types.ObjectId,
            ref: "Property",
            required: true,
        },
        roomId: {
            type: mongoose.Types.ObjectId,
            required: true,
        },
        label: {
            type: String,
            required: true,
            trim: true,
            maxLength: 10,
        },
        price: {
            type: Number,
            required: true,
            min: 0,
        },
        status: {
            type: String,
            enum: BedStatusEnum,
            default: BedStatusEnum.available,
        },
        tenantId: {
            type: mongoose.Types.ObjectId,
            ref: "User",
        },
        bookingId: {
            type: mongoose.Types.ObjectId,
            ref: "Booking",
        },
    },
    {
        timestamps: true,
        strict: true,
        strictQuery: true,
    }
);

bedSchema.index({ propertyId: 1, status: 1 });


export const bedModel =
    mongoose.models.Bed || mongoose.model<Ibed>("Bed", bedSchema);
