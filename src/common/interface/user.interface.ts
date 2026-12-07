import { GenderEnum, LanguageEnum, RoleEnum, UniversityEnum } from "../utils/index.js";

export interface IemergencyContact {
    name: string;
    relation: string;
    phone: string;
}

export interface Iuser {
    fullName: string;
    email: string;
    password: string;
    role: RoleEnum;
    phone?: string;
    phoneHash?: string;
    gender?: GenderEnum;
    language: LanguageEnum;
    confirmEmail?: Date;
    changeCredentialTime?: Date;
    image?: string;
    university?: UniversityEnum;
    faculty?: string;
    studentId?: string;
    emergencyContact?: IemergencyContact;
    verifiedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}
