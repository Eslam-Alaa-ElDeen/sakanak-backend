import mongoose from "mongoose";
import { AmenityEnum, BedStatusEnum, GenderPolicyEnum, HouseRuleEnum, PropertyStatusEnum, PropertyTypeEnum, UniversityEnum } from "../utils/index.js";

export interface Iroom {
    _id: mongoose.Types.ObjectId;
    name: string;
    label?: string;
}

export interface IgeoPoint {
    type: "Point";
    coordinates: [number, number];
}

export interface Iproperty {
    owner: mongoose.Types.ObjectId;
    folderId: string;
    title: string;
    description?: string;
    type: PropertyTypeEnum;
    price: number;
    university?: UniversityEnum;
    area?: string;
    city?: string;
    distanceMinutes?: number;
    address?: string;
    location?: IgeoPoint;
    genderPolicy: GenderPolicyEnum;
    bathrooms: number;
    amenities: AmenityEnum[];
    houseRules: HouseRuleEnum[];
    quietHoursFrom?: string;
    photos: string[];
    rooms: Iroom[];
    bedrooms: number;
    bedsTotal: number;
    status: PropertyStatusEnum;
    rejectReason?: string;
    verifiedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export interface Ibed {
    propertyId: mongoose.Types.ObjectId;
    roomId: mongoose.Types.ObjectId;
    label: string;
    price: number;
    status: BedStatusEnum;
    tenantId?: mongoose.Types.ObjectId;
    bookingId?: mongoose.Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}
