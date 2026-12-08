import mongoose from "mongoose";
import { Ifaq } from "../../common/interface";
import { LanguageEnum } from "../../common/utils/index.js";


const faqSchema = new mongoose.Schema<Ifaq>(
    {
        question: {
            type: String,
            required: true,
            trim: true,
            minLength: 5,
            maxLength: 300,
        },
        answer: {
            type: String,
            required: true,
            trim: true,
            minLength: 5,
            maxLength: 2000,
        },
        language: {
            type: String,
            enum: LanguageEnum,
            default: LanguageEnum.ar,
        },
        // an inactive faq is hidden from the assistant (the vector index may still contain it)
        isActive: {
            type: Boolean,
            default: true,
        },
    },
    {
        timestamps: true,
        strict: true,
        strictQuery: true,
    }
);

faqSchema.index({ isActive: 1, createdAt: -1 });


export const faqModel =
    mongoose.models.Faq || mongoose.model<Ifaq>("Faq", faqSchema);
