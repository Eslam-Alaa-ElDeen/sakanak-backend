
import { Model } from "mongoose";

import { Inotification } from "../../common/interface";
import { MainRepo } from "./main.repo.js";
import { notificationModel } from "../models/notification.model.js";



export  class NotificationRepo extends MainRepo<Inotification> {
    constructor(public readonly model: Model<Inotification> = notificationModel) {
        super(model);
    }
}
