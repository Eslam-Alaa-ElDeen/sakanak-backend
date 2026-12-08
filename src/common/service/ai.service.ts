import axios, { AxiosInstance, isAxiosError } from "axios";
import { SAKANAK_AI_URL, SAKANAK_API_KEY } from "../../config/config.service.js";
import { AssistantDocumentTypeEnum, GenderPolicyEnum, UniversityEnum } from "../utils/index.js";
import {
    BadRequestException,
    InternalServerErrorException,
    ServiceUnavailableException
} from "../exception/app.exception.js";

export interface AiSearchRequest {
    query: string;
    n_results?: number;
    document_type?: AssistantDocumentTypeEnum;
    gender_policy?: GenderPolicyEnum;
    university?: UniversityEnum;
    max_price?: number;
    available_only?: boolean;
}

export interface AiSearchResult {
    id: string;
    document_type: AssistantDocumentTypeEnum;
    metadata: { document_id?: string } & Record<string, unknown>;
    // lower is closer. It is only for ranking, it is NOT a confidence percentage
    distance: number;
}

export interface AiSearchResponse {
    query: string;
    total_results: number;
    results: AiSearchResult[];
}

// server to server client of the SAKANAK AI (semantic search). The api key never leaves the backend
export interface AiIndexDocument {
    document_type: AssistantDocumentTypeEnum;
    document_id: string;
    text: string;
    metadata: Record<string, string | number | boolean>;
}

export class AiService {
    private readonly client: AxiosInstance;

    constructor() {
        this.client = axios.create({
            baseURL: SAKANAK_AI_URL,
            timeout: 20000,
            headers: {
                "X-API-Key": SAKANAK_API_KEY,
                "Content-Type": "application/json",
            },
        });
    }

    // we never forward the raw AI error to the user (it can contain internal details)
    private toException(error: unknown) {
        if (isAxiosError(error)) {
            const status = error.response?.status;
            console.error("sakanak ai error:", status ?? error.code, error.message);

            if (status === 401 || status === 503) {
                return new InternalServerErrorException("the assistant is not configured correctly");
            }
            if (status === 422) {
                return new BadRequestException("invalid search request");
            }
        } else {
            console.error("sakanak ai error:", error);
        }
        return new ServiceUnavailableException("the assistant is not available right now, try again later");
    }

    async search(payload: AiSearchRequest): Promise<AiSearchResponse> {
        try {
            const { data } = await this.client.post<AiSearchResponse>("/search", payload);
            return {
                query: data.query,
                total_results: data.total_results,
                results: Array.isArray(data.results) ? data.results : [],
            };
        } catch (error) {
            throw this.toException(error);
        }
    }

    async upsertDocument(doc: AiIndexDocument): Promise<void> {
        // the first call can be slow (the AI server may be waking up / loading the model)
        await this.client.put(`/index/${doc.document_type}/${doc.document_id}`, { text: doc.text, metadata: doc.metadata }, { timeout: 60000 });
    }

    async deleteDocument(type: AssistantDocumentTypeEnum, id: string): Promise<void> {
        await this.client.delete(`/index/${type}/${id}`);
    }

    // bulk upsert only, it does not delete what is missing from the list
    async rebuild(documents: AiIndexDocument[]): Promise<void> {
        await this.client.post("/index/rebuild", { documents }, { timeout: 120000 });
    }

    async health(): Promise<boolean> {
        try {
            const { data } = await this.client.get<{ status?: string }>("/health");
            return data.status === "healthy";
        } catch {
            return false;
        }
    }
}

export const aiInstance = new AiService();
