import { HydratedDocument, Types } from "mongoose";
import { BedRepo } from "../../DB/repositories/bed.repo.js";
import { FaqRepo } from "../../DB/repositories/faq.repo.js";
import { PropertyRepo } from "../../DB/repositories/property.repo.js";
import { Iproperty, Iuser } from "../../common/interface";
import {
    AssistantDocumentTypeEnum,
    BedStatusEnum,
    GenderPolicyEnum,
    LanguageEnum,
    PropertyStatusEnum,
    UniversityEnum
} from "../../common/utils/index.js";
import { NotFoundException } from "../../common/exception/app.exception.js";
import { aiInstance, AiSearchRequest, AiSearchResult } from "../../common/service/ai.service.js";
import aiSyncService from "../../common/service/ai-sync.service.js";
import propertyService from "../property/property.service.js";

type UserDoc = HydratedDocument<Iuser>;
type PropertyDoc = HydratedDocument<Iproperty>;
type PropertyCardType = Awaited<ReturnType<typeof propertyService.formatCards>>[number];

export interface ISearchBody {
    query: string;
    type?: AssistantDocumentTypeEnum;
    university?: UniversityEnum;
    maxPrice?: number;
    genderPolicy?: GenderPolicyEnum;
    availableOnly?: boolean;
    limit: number;
}

// the AI sample data uses ids like P101, only a real mongo _id can be loaded
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

const hasArabic = (text: string): boolean => /[؀-ۿ]/.test(text);

const MESSAGES = {
    ar: {
        found: (count: number) => `لقيتلك ${count} ${count === 1 ? "نتيجة" : "نتائج"} مناسبة`,
        faq: "دي أقرب إجابات لسؤالك",
        none: "مفيش نتائج مطابقة، جرّب تغيّر الكلمات أو الفلاتر",
    },
    en: {
        found: (count: number) => `I found ${count} matching ${count === 1 ? "result" : "results"}`,
        faq: "These are the closest answers to your question",
        none: "No matching results, try different words or filters",
    },
};

class AssistantService {
    private readonly propertyRepo = new PropertyRepo();
    private readonly bedRepo = new BedRepo();
    private readonly faqRepo = new FaqRepo();

    constructor() {}

    private idsOf(results: AiSearchResult[], type: AssistantDocumentTypeEnum): string[] {
        return results
            .filter((result) => result.document_type === type)
            .map((result) => result.metadata?.document_id)
            .filter((id): id is string => typeof id === "string" && OBJECT_ID.test(id));
    }

    // MongoDB is the source of truth: the AI only gives the ids and the order,
    // so the status, the filters and the privacy rules are applied here again
    async search(body: ISearchBody, user: UserDoc) {
        const request: AiSearchRequest = {
            query: body.query,
            // we ask for more than we need because some ids are dropped by the checks below
            n_results: Math.min(10, body.limit * 2),
            ...(body.type ? { document_type: body.type } : {}),
            ...(body.genderPolicy ? { gender_policy: body.genderPolicy } : {}),
            ...(body.university ? { university: body.university } : {}),
            ...(body.maxPrice !== undefined ? { max_price: body.maxPrice } : {}),
            ...(body.availableOnly !== undefined ? { available_only: body.availableOnly } : {}),
        };

        const ai = await aiInstance.search(request);
        const language = hasArabic(body.query) ? LanguageEnum.ar : LanguageEnum.en;

        const propertyIds = this.idsOf(ai.results, AssistantDocumentTypeEnum.apartment);
        const bedIds = this.idsOf(ai.results, AssistantDocumentTypeEnum.bed);
        const faqIds = this.idsOf(ai.results, AssistantDocumentTypeEnum.faq);

        const [beds, faqs] = await Promise.all([
            bedIds.length
                ? this.bedRepo.find({ _id: { $in: bedIds }, status: BedStatusEnum.available })
                : Promise.resolve([]),
            faqIds.length
                ? this.faqRepo.find({ _id: { $in: faqIds }, isActive: true })
                : Promise.resolve([]),
        ]);

        // the properties of the apartments and of the beds, only the active ones
        const allPropertyIds = [...new Set([...propertyIds, ...beds.map((bed) => bed.propertyId.toString())])];
        const properties: PropertyDoc[] = allPropertyIds.length
            ? await this.propertyRepo.find({ _id: { $in: allPropertyIds }, status: PropertyStatusEnum.active })
            : [];

        // formatCards hides the address and the phone, and rounds the coordinates (same as the explore page)
        const cards = await propertyService.formatCards(properties, user);
        const cardOf = new Map<string, PropertyCardType>(cards.map((card) => [card._id.toString(), card]));
        const propertyOf = new Map<string, PropertyDoc>(properties.map((property) => [property._id.toString(), property]));
        const bedOf = new Map(beds.map((bed) => [bed._id.toString(), bed]));
        const faqOf = new Map(faqs.map((faq) => [faq._id.toString(), faq]));

        // the explicit filters of the student are checked on the real data too
        const passes = (property: PropertyDoc, price: number): boolean =>
            (body.university === undefined || property.university === body.university) &&
            (body.genderPolicy === undefined || property.genderPolicy === body.genderPolicy) &&
            (body.maxPrice === undefined || price <= body.maxPrice);

        const results: Record<string, unknown>[] = [];
        const seen = new Set<string>();

        // the order of the AI is kept
        for (const result of ai.results) {
            const id = result.metadata?.document_id;
            if (typeof id !== "string" || !OBJECT_ID.test(id) || seen.has(`${result.document_type}:${id}`)) continue;
            seen.add(`${result.document_type}:${id}`);

            if (result.document_type === AssistantDocumentTypeEnum.apartment) {
                const property = propertyOf.get(id);
                const card = cardOf.get(id);
                if (property && card && passes(property, property.price)) {
                    results.push({ type: AssistantDocumentTypeEnum.apartment, property: card });
                }
            } else if (result.document_type === AssistantDocumentTypeEnum.bed) {
                const bed = bedOf.get(id);
                const property = bed ? propertyOf.get(bed.propertyId.toString()) : undefined;
                const card = bed ? cardOf.get(bed.propertyId.toString()) : undefined;
                if (bed && property && card && passes(property, bed.price)) {
                    results.push({
                        type: AssistantDocumentTypeEnum.bed,
                        bed: {
                            _id: bed._id,
                            label: bed.label,
                            price: bed.price,
                            roomName: property.rooms.find((room) => room._id.equals(bed.roomId))?.name ?? null,
                        },
                        property: card,
                    });
                }
            } else if (result.document_type === AssistantDocumentTypeEnum.faq) {
                const faq = faqOf.get(id);
                if (faq) {
                    results.push({
                        type: AssistantDocumentTypeEnum.faq,
                        faq: { _id: faq._id, question: faq.question, answer: faq.answer },
                    });
                }
            }
            if (results.length >= body.limit) break;
        }

        const text = MESSAGES[language];
        const onlyFaq = results.length > 0 && results.every((result) => result.type === AssistantDocumentTypeEnum.faq);
        const message = !results.length ? text.none : onlyFaq ? text.faq : text.found(results.length);

        return { query: body.query, language, message, total: results.length, results };
    }

    // ---------- faq (admin) ----------

    async createFaq(body: { question: string; answer: string; language: LanguageEnum; isActive: boolean }) {
        const faq = await this.faqRepo.create({ data: body });
        void aiSyncService.syncFaq(faq._id);
        return faq;
    }

    async listFaqs({ page, limit }: { page?: number; limit?: number }) {
        return await this.faqRepo.paginate({}, { page: page ?? 1, limit: limit ?? 10, sort: { createdAt: -1 } });
    }

    async updateFaq(
        faqId: string,
        body: { question?: string; answer?: string; language?: LanguageEnum; isActive?: boolean }
    ) {
        const faq = await this.faqRepo.findOneAndUpdate({ _id: faqId }, body);
        if (!faq) {
            throw new NotFoundException("FAQ not found");
        }
        void aiSyncService.syncFaq(faq._id);
        return faq;
    }

    async removeFaq(faqId: string) {
        const faq = await this.faqRepo.findOneAndDelete({ _id: faqId });
        if (!faq) {
            throw new NotFoundException("FAQ not found");
        }
        void aiSyncService.removeDocuments(AssistantDocumentTypeEnum.faq, [faq._id]);
        return { _id: faq._id };
    }

    async health() {
        return { ai: (await aiInstance.health()) ? "healthy" : "unreachable" };
    }

    // uploads every active property, available bed and active faq to the AI index (first load / repair)
    async sync() {
        return await aiSyncService.backfill();
    }
}

export default new AssistantService();
