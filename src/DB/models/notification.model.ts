import mongoose from "mongoose";
import { Inotification } from "../../common/interface";
import { NotificationTypeEnum } from "../../common/utils/index.js";


const notificationSchema = new mongoose.Schema<Inotification>(
    {
        userId: {
            type: mongoose.Types.ObjectId,
            ref: "User",
            required: true,
        },
        type: {
            type: String,
            enum: NotificationTypeEnum,
            required: true,
        },
        title: {
            type: String,
            required: true,
        },
        body: {
            type: String,
            required: true,
        },
        data: {
            type: mongoose.Schema.Types.Mixed,
        },
        isRead: {
            type: Boolean,
            default: false,
        },
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
        strict: true,
        strictQuery: true,
    }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, isRead: 1 });


export const notificationModel =
    mongoose.models.Notification || mongoose.model<Inotification>("Notification", notificationSchema);
