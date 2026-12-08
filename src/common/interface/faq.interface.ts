import mongoose from "mongoose";
import { LanguageEnum } from "../utils/index.js";

export interface Ifaq {
    _id: mongoose.Types.ObjectId;
    question: string;
    answer: string;
    language: LanguageEnum;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}
