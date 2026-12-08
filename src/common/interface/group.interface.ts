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
    // the creator is the first member
    members: mongoose.Types.ObjectId[];
    // students waiting for the approval of the creator
    requests: mongoose.Types.ObjectId[];
    createdAt: Date;
    updatedAt: Date;
}
