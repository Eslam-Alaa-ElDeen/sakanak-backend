import mongoose from "mongoose";
import { BookingStatusEnum } from "../utils/index.js";

export interface Ibooking {
    code: string;
    studentId: mongoose.Types.ObjectId;
    ownerId: mongoose.Types.ObjectId;
    propertyId: mongoose.Types.ObjectId;
    bedId: mongoose.Types.ObjectId;
    isWholeProperty: boolean;
    bedIds?: mongoose.Types.ObjectId[];
    moveInDate: Date;
    durationMonths: number;
    pricePerMonth: number;
    status: BookingStatusEnum;
    rejectReason?: string;
    approvedAt?: Date;
    movedInAt?: Date;
    movedOutAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}
