import mongoose, { HydratedDocument } from "mongoose";
import { GenderEnum, LanguageEnum, RoleEnum, UniversityEnum } from "../../common/utils/enum";
import { Iuser } from "../../common/interface/index";
import { SALT } from "../../config/config.service.js";
import { Hash, HashDeterministic } from "../../common/security/hash.security.js";
import { Encrypt } from "../../common/security/encryption.security.js";

const userSchema = new mongoose.Schema<Iuser>(
    {
    fullName: {
        type: String,
        minLength: 3,
        maxLength: 80,
        trim: true,
        required: true,
    },
    email: {
        type: String,
        unique: true,
        required: true,
        lowercase: true,
        trim: true,
    },
    password: {
        type: String,
        required: true,
    },
    role: {
        type: String,
        enum: RoleEnum,
        default: RoleEnum.student,
    },
    phone: String,
    phoneHash: {
        type: String,
        unique: true,
        sparse: true,
    },
    gender: {
        type: String,
        enum: GenderEnum,
    },
    language: {
        type: String,
        enum: LanguageEnum,
        default: LanguageEnum.en,
    },
    confirmEmail: Date,
    changeCredentialTime: Date,
    image: String,
    university: {
        type: String,
        enum: UniversityEnum,
    },
    faculty: {
        type: String,
        trim: true,
        maxLength: 80,
    },
    studentId: {
        type: String,
        trim: true,
        maxLength: 40,
    },
    emergencyContact: {
        type: new mongoose.Schema(
            {
                name: { type: String, required: true, trim: true },
                relation: { type: String, required: true, trim: true },
                phone: { type: String, required: true },
            },
            { _id: false }
        ),
    },
    verifiedAt: Date,
    },
    {
        timestamps: true,
        strict: true,
        strictQuery: true,
        toJSON: {
            transform(_doc, ret: Record<string, unknown>) {
                delete ret.password
                delete ret.phoneHash
                delete ret.__v
                return ret
            }
        }
    }
);

userSchema.pre("save",async function(this:HydratedDocument<Iuser>){
    if(this.isModified("password"))
        this.password=await Hash(this.password, SALT)

    if(this.isModified("phone") && this.phone){
        this.phoneHash=HashDeterministic(this.phone)
        this.phone=await Encrypt(this.phone)
    }
})


export const userModel =
    mongoose.models.User || mongoose.model<Iuser>("User", userSchema);
