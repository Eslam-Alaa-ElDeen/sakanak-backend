import { HydratedDocument, QueryFilter, Types } from "mongoose";
import { NotificationRepo } from "../../DB/repositories/notification.repo.js";
import { Inotification, Iuser } from "../../common/interface";
import { NotificationFilterEnum, NotificationTypeEnum } from "../../common/utils/index.js";
import { NotFoundException } from "../../common/exception/app.exception.js";
import { fcmService } from "../../common/service/notification.service.js";

class NotificationService {
    private readonly notificationRepo = new NotificationRepo();
    private readonly fcmService =  fcmService;

    constructor() {}

    // called by the other modules. A notification failure must never break the main action
    async notify({ userId, type, title, body, data }: {
        userId: Types.ObjectId | string;
        type: NotificationTypeEnum;
        title: string;
        body: string;
        data?: Record<string, string>;
    }): Promise<void> {
        try {
            await this.notificationRepo.create({
                data: {
                    userId: new Types.ObjectId(userId),
                    type,
                    title,
                    body,
                    ...(data ? { data } : {}),
                }
            });
            const tokens = await this.fcmService.getFCMs({ userId });
            if(tokens&&tokens.length>0){
                await this.fcmService.sendNotifications({
                    tokens,
                    notification: { title, body },
                });
            }
        } catch (error) {
            console.error("failed to create notification", error);
        }
    }

    async list(
        { filter = NotificationFilterEnum.all, page, limit }:
        { filter?: NotificationFilterEnum, page?: number, limit?: number },
        user: HydratedDocument<Iuser>
    ) {
        const query: QueryFilter<Inotification> = { userId: user._id };

        if (filter === NotificationFilterEnum.unread) query.isRead = false;
        if (filter === NotificationFilterEnum.booking) query.type = NotificationTypeEnum.booking;
        if (filter === NotificationFilterEnum.roommate) query.type = NotificationTypeEnum.roommate;

        const [{ dataInfo, data }, unreadCount] = await Promise.all([
            this.notificationRepo.paginate(query, {
                page: page ?? 1,
                limit: limit ?? 20,
                sort: { createdAt: -1 },
            }),
            this.notificationRepo.countDocuments({ userId: user._id, isRead: false }),
        ]);

        return { dataInfo, unreadCount, data };
    }

    async unreadCount(user: HydratedDocument<Iuser>) {
        const unreadCount = await this.notificationRepo.countDocuments({ userId: user._id, isRead: false });
        return { unreadCount };
    }

    async markAllRead(user: HydratedDocument<Iuser>) {
        const result = await this.notificationRepo.updateMany({
            filter: { userId: user._id, isRead: false },
            update: { isRead: true },
        });
        return { updated: result.modifiedCount };
    }

    async markRead(notificationId: string, user: HydratedDocument<Iuser>) {
        const notification = await this.notificationRepo.findOneAndUpdate(
            { _id: notificationId, userId: user._id },
            { isRead: true }
        );

        if (!notification) {
            throw new NotFoundException("Notification not found");
        }
        return notification;
    }
}

export default new NotificationService();
