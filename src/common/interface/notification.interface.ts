import mongoose from "mongoose";
import { NotificationTypeEnum } from "../utils/index.js";

export interface Inotification {
    userId: mongoose.Types.ObjectId;
    type: NotificationTypeEnum;
    title: string;
    body: string;
    data?: Record<string, string>;
    isRead: boolean;
    createdAt: Date;
}
