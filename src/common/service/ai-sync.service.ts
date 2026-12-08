import { HydratedDocument, Types } from "mongoose";
import { isAxiosError } from "axios";
import { BedRepo } from "../../DB/repositories/bed.repo.js";
import { FaqRepo } from "../../DB/repositories/faq.repo.js";
import { PropertyRepo } from "../../DB/repositories/property.repo.js";
import { Ibed, Ifaq, Iproperty } from "../interface";
import { AssistantDocumentTypeEnum, BedStatusEnum, PropertyStatusEnum } from "../utils/index.js";
import { aiInstance, AiIndexDocument } from "./ai.service.js";

type PropertyDoc = HydratedDocument<Iproperty>;
type BedDoc = HydratedDocument<Ibed>;
type FaqDoc = HydratedDocument<Ifaq>;

const TYPE = AssistantDocumentTypeEnum;

// keeps the AI vector index in line with MongoDB. MongoDB stays the source of truth.
// Every public method swallows its errors: a failed sync is logged and must never fail the user's request.
// Privacy: the address, the phone and the coordinates are NEVER put in the indexed text.
class AiSyncService {
    private readonly propertyRepo = new PropertyRepo();
    private readonly bedRepo = new BedRepo();
    private readonly faqRepo = new FaqRepo();

    constructor() {}

    private log(action: string, error: unknown) {
        if (isAxiosError(error)) {
            console.error(`ai sync ${action} failed:`, error.response?.status ?? error.code, JSON.stringify(error.response?.data ?? error.message));
        } else {
            console.error(`ai sync ${action} failed:`, error);
        }
    }

    // ---------- documents ----------

    private propertyDocument(property: PropertyDoc): AiIndexDocument {
        const text = [
            property.title,
            property.description,
            `type: ${property.type}`,
            property.city && `city: ${property.city}`,
            property.area && `area: ${property.area}`,
            property.university && `university: ${property.university}`,
            property.distanceMinutes !== undefined && `${property.distanceMinutes} minutes from the university`,
            `price: ${property.price} EGP per month`,
            `gender: ${property.genderPolicy}`,
            `bedrooms: ${property.bedrooms}, bathrooms: ${property.bathrooms}`,
            property.amenities.length && `amenities: ${property.amenities.join(", ")}`,
            property.houseRules.length && `house rules: ${property.houseRules.join(", ")}`,
        ]
            .filter(Boolean)
            .join(". ");

        return {
            document_type: TYPE.apartment,
            document_id: property._id.toString(),
            text,
            metadata: {
                document_type: TYPE.apartment,
                document_id: property._id.toString(),
                status: "active",
                price: property.price,
                gender_policy: property.genderPolicy,
                ...(property.university ? { university: property.university } : {}),
                ...(property.city ? { city: property.city } : {}),
            },
        };
    }

    private bedDocument(bed: BedDoc, property: PropertyDoc): AiIndexDocument {
        const room = property.rooms.find((r) => r._id.equals(bed.roomId));
        const text = [
            `bed ${bed.label}`,
            room && `room: ${room.name}`,
            `in ${property.title}`,
            property.city && `city: ${property.city}`,
            property.area && `area: ${property.area}`,
            property.university && `university: ${property.university}`,
            `price: ${bed.price} EGP per month`,
            `gender: ${property.genderPolicy}`,
        ]
            .filter(Boolean)
            .join(". ");

        return {
            document_type: TYPE.bed,
            document_id: bed._id.toString(),
            text,
            metadata: {
                document_type: TYPE.bed,
                document_id: bed._id.toString(),
                property_id: property._id.toString(),
                status: "available",
                price: bed.price,
                gender_policy: property.genderPolicy,
                ...(property.university ? { university: property.university } : {}),
                ...(property.city ? { city: property.city } : {}),
            },
        };
    }

    private faqDocument(faq: FaqDoc): AiIndexDocument {
        return {
            document_type: TYPE.faq,
            document_id: faq._id.toString(),
            text: `${faq.question} ${faq.answer}`,
            metadata: { document_type: TYPE.faq, document_id: faq._id.toString(), language: faq.language },
        };
    }

    // ---------- reconcile ----------

    // the active property and its available beds are in the index, everything else of it is not.
    // Call it after anything that changes the property, its rooms/beds or a bed status.
    async syncProperty(propertyIdInput: Types.ObjectId | string): Promise<void> {
        const propertyId = propertyIdInput.toString();
        try {
            const property = await this.propertyRepo.findById(propertyId);
            const beds = await this.bedRepo.find({ propertyId: new Types.ObjectId(propertyId) });

            if (!property || property.status !== PropertyStatusEnum.active) {
                await aiInstance.deleteDocument(TYPE.apartment, propertyId.toString()).catch((e) => this.log("delete apartment", e));
                await Promise.all(beds.map((bed) => aiInstance.deleteDocument(TYPE.bed, bed._id.toString()).catch((e) => this.log("delete bed", e))));
                return;
            }

            await aiInstance.upsertDocument(this.propertyDocument(property));
            await Promise.all(
                beds.map((bed) =>
                    bed.status === BedStatusEnum.available
                        ? aiInstance.upsertDocument(this.bedDocument(bed, property)).catch((e) => this.log("upsert bed", e))
                        : aiInstance.deleteDocument(TYPE.bed, bed._id.toString()).catch((e) => this.log("delete bed", e))
                )
            );
        } catch (error) {
            this.log("property", error);
        }
    }

    // only the beds of an active property (a bed changed status, e.g. booking / move in / move out)
    async syncBed(bedIdInput: Types.ObjectId | string): Promise<void> {
        const bedId = bedIdInput.toString();
        try {
            const bed = await this.bedRepo.findById(bedId);
            if (!bed) {
                await aiInstance.deleteDocument(TYPE.bed, bedId.toString());
                return;
            }
            const property = await this.propertyRepo.findById(bed.propertyId.toString());
            if (property && property.status === PropertyStatusEnum.active && bed.status === BedStatusEnum.available) {
                await aiInstance.upsertDocument(this.bedDocument(bed, property));
            } else {
                await aiInstance.deleteDocument(TYPE.bed, bed._id.toString());
            }
        } catch (error) {
            this.log("bed", error);
        }
    }

    // documents of things that are already deleted from MongoDB (or are about to be)
    async removeDocuments(type: AssistantDocumentTypeEnum, ids: Array<Types.ObjectId | string>): Promise<void> {
        await Promise.all(ids.map((id) => aiInstance.deleteDocument(type, id.toString()).catch((e) => this.log(`delete ${type}`, e))));
    }

    async syncFaq(faqIdInput: Types.ObjectId | string): Promise<void> {
        const faqId = faqIdInput.toString();
        try {
            const faq = await this.faqRepo.findById(faqId);
            if (faq && faq.isActive) {
                await aiInstance.upsertDocument(this.faqDocument(faq));
            } else {
                await aiInstance.deleteDocument(TYPE.faq, faqId.toString());
            }
        } catch (error) {
            this.log("faq", error);
        }
    }

    // ---------- first load ----------

    // uploads everything that should be searchable. It only upserts, it does NOT remove old/sample ids
    // (the AI side has to clear those). Unlike the hooks it reports the error, so the admin can see a 422.
    async backfill() {
        const properties = await this.propertyRepo.find({ status: PropertyStatusEnum.active });
        const propertyIds = properties.map((p) => p._id);
        const beds = propertyIds.length
            ? await this.bedRepo.find({ propertyId: { $in: propertyIds }, status: BedStatusEnum.available })
            : [];
        const faqs = await this.faqRepo.find({ isActive: true });

        const propertyOf = new Map(properties.map((p) => [p._id.toString(), p]));
        const documents: AiIndexDocument[] = [
            ...properties.map((p) => this.propertyDocument(p)),
            ...beds.flatMap((b) => {
                const property = propertyOf.get(b.propertyId.toString());
                return property ? [this.bedDocument(b, property)] : [];
            }),
            ...faqs.map((f) => this.faqDocument(f)),
        ];

        // one by one: a slow AI server (cold start / embedding) must not fail the whole upload.
        // A failed document is retried once, then reported, and the others continue.
        const failed: { document_type: string; document_id: string; error: string }[] = [];
        for (const doc of documents) {
            let lastError: unknown;
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    await aiInstance.upsertDocument(doc);
                    lastError = undefined;
                    break;
                } catch (error) {
                    lastError = error;
                }
            }
            if (lastError) {
                this.log(`backfill ${doc.document_type} ${doc.document_id}`, lastError);
                failed.push({
                    document_type: doc.document_type,
                    document_id: doc.document_id,
                    error: isAxiosError(lastError) ? String(lastError.response?.status ?? lastError.code) : "unknown",
                });
            }
        }

        return {
            apartments: properties.length,
            beds: beds.length,
            faqs: faqs.length,
            total: documents.length,
            uploaded: documents.length - failed.length,
            failed,
        };
    }
}

export default new AiSyncService();
