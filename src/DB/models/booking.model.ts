import mongoose from "mongoose";
import { Ibooking } from "../../common/interface";
import { BookingStatusEnum } from "../../common/utils/index.js";


const bookingSchema = new mongoose.Schema<Ibooking>(
    {
        code: {
            type: String,
            required: true,
            unique: true,
        },
        studentId: {
            type: mongoose.Types.ObjectId,
            ref: "User",
            required: true,
        },
        ownerId: {
            type: mongoose.Types.ObjectId,
            ref: "User",
            required: true,
        },
        propertyId: {
            type: mongoose.Types.ObjectId,
            ref: "Property",
            required: true,
        },
        // for a whole-property booking this is the first bed (label order), the full list is in bedIds
        bedId: {
            type: mongoose.Types.ObjectId,
            ref: "Bed",
            required: true,
        },
        isWholeProperty: {
            type: Boolean,
            default: false,
        },
        // only for a whole-property booking: every bed of the property when the request was made
        bedIds: {
            type: [mongoose.Types.ObjectId],
            ref: "Bed",
            default: undefined,
        },
        moveInDate: {
            type: Date,
            required: true,
        },
        durationMonths: {
            type: Number,
            required: true,
        },
        pricePerMonth: {
            type: Number,
            required: true,
        },
        status: {
            type: String,
            enum: BookingStatusEnum,
            default: BookingStatusEnum.pending,
        },
        rejectReason: String,
        approvedAt: Date,
        movedInAt: Date,
        movedOutAt: Date,
    },
    {
        timestamps: true,
        strict: true,
        strictQuery: true,
    }
);

bookingSchema.index({ studentId: 1, status: 1, createdAt: -1 });
bookingSchema.index({ ownerId: 1, status: 1, createdAt: -1 });
bookingSchema.index({ bedId: 1, status: 1 });
bookingSchema.index({ bedIds: 1, status: 1 }, { sparse: true });
bookingSchema.index({ propertyId: 1, status: 1 });

// a student can't have two live requests on the same bed
bookingSchema.index(
    { studentId: 1, bedId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            status: {
                $in: [
                    BookingStatusEnum.pending,
                    BookingStatusEnum.approved,
                    BookingStatusEnum.movedIn,
                ],
            },
        },
    }
);


export const bookingModel =
    mongoose.models.Booking || mongoose.model<Ibooking>("Booking", bookingSchema);
