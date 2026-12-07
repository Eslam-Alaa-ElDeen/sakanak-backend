import mongoose from "mongoose";
import { Iproperty } from "../../common/interface";
import {
    AmenityEnum,
    GenderPolicyEnum,
    HouseRuleEnum,
    PropertyStatusEnum,
    PropertyTypeEnum,
    UniversityEnum
} from "../../common/utils/index.js";

const roomSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            maxLength: 40,
        },
        label: {
            type: String,
            trim: true,
            maxLength: 40,
        },
    }
);

const propertySchema = new mongoose.Schema<Iproperty>(
    {
        owner: {
            type: mongoose.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        folderId: {
            type: String,
            required: true,
        },
        title: {
            type: String,
            required: true,
            trim: true,
            minLength: 5,
            maxLength: 100,
        },
        description: {
            type: String,
            trim: true,
            maxLength: 2000,
        },
        type: {
            type: String,
            enum: PropertyTypeEnum,
            required: true,
        },
        price: {
            type: Number,
            required: true,
            min: 0,
        },
        university: {
            type: String,
            enum: UniversityEnum,
        },
        area: {
            type: String,
            trim: true,
        },
        city: {
            type: String,
            trim: true,
        },
        distanceMinutes: {
            type: Number,
            min: 0,
        },
        address: {
            type: String,
            trim: true,
            maxLength: 200,
        },
        location: {
            type: {
                type: String,
                enum: ["Point"],
            },
            coordinates: {
                type: [Number],
            },
        },
        genderPolicy: {
            type: String,
            enum: GenderPolicyEnum,
            default: GenderPolicyEnum.any,
        },
        bathrooms: {
            type: Number,
            default: 1,
            min: 0,
        },
        amenities: {
            type: [String],
            enum: AmenityEnum,
            default: [],
        },
        houseRules: {
            type: [String],
            enum: HouseRuleEnum,
            default: [],
        },
        quietHoursFrom: String,
        photos: {
            type: [String],
            default: [],
        },
        rooms: {
            type: [roomSchema],
            default: [],
        },
        bedrooms: {
            type: Number,
            default: 0,
        },
        bedsTotal: {
            type: Number,
            default: 0,
        },
        status: {
            type: String,
            enum: PropertyStatusEnum,
            default: PropertyStatusEnum.draft,
        },
        rejectReason: String,
        verifiedAt: Date,
    },
    {
        timestamps: true,
        strict: true,
        strictQuery: true,
    }
);

propertySchema.index({ status: 1, university: 1, area: 1, price: 1 });
propertySchema.index({ location: "2dsphere" }, { sparse: true });


export const propertyModel =
    mongoose.models.Property || mongoose.model<Iproperty>("Property", propertySchema);
