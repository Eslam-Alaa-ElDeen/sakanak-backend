import mongoose from "mongoose";
import { UniversityEnum } from "../utils/index.js";

export interface Igroup {
    _id: mongoose.Types.ObjectId;
    name: string;
    university: UniversityEnum;
    area: string;
    description?: string;
    rentPerPerson: number;
    maxMembers: number;
    creatorId: mongoose.Types.ObjectId;
    members: mongoose.Types.ObjectId[];
    requests: mongoose.Types.ObjectId[];
    createdAt: Date;
    updatedAt: Date;
}
