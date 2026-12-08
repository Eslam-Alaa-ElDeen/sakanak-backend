import mongoose from "mongoose";
import { Igroup } from "../../common/interface";
import { UniversityEnum } from "../../common/utils/index.js";


const groupSchema = new mongoose.Schema<Igroup>(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            minLength: 4,
            maxLength: 80,
        },
        university: {
            type: String,
            enum: UniversityEnum,
            required: true,
        },
        area: {
            type: String,
            required: true,
            trim: true,
            minLength: 2,
            maxLength: 60,
        },
        description: {
            type: String,
            trim: true,
            maxLength: 500,
        },
        rentPerPerson: {
            type: Number,
            required: true,
            min: 0,
        },
        maxMembers: {
            type: Number,
            required: true,
            min: 2,
            max: 8,
        },
        creatorId: {
            type: mongoose.Types.ObjectId,
            ref: "User",
            required: true,
        },
        members: {
            type: [{ type: mongoose.Types.ObjectId, ref: "User" }],
            default: [],
        },
        requests: {
            type: [{ type: mongoose.Types.ObjectId, ref: "User" }],
            default: [],
        },
    },
    {
        timestamps: true,
        strict: true,
        strictQuery: true,
    }
);

groupSchema.index({ createdAt: -1 });
groupSchema.index({ university: 1, createdAt: -1 });
groupSchema.index({ creatorId: 1 });


export const groupModel =
    mongoose.models.Group || mongoose.model<Igroup>("Group", groupSchema);
