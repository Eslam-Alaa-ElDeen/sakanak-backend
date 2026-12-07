
import {
    Model,
    QueryFilter,
    QueryOptions,
    PopulateOptions,
    AnyKeys,
    CreateOptions,
    UpdateQuery,
    MongooseUpdateQueryOptions,
    UpdateWriteOpResult,
    HydratedDocument,
    DeleteResult
} from "mongoose";

import { IFindOptions, IPaginatedResult } from "../../common/interface";
import { escapeRegex } from "../../common/utils/regex.js";



export abstract class MainRepo<T> {
    constructor(public readonly model: Model<T>) {}

    create(
        { data }: { data: AnyKeys<T> }
    ): Promise<HydratedDocument<T>>;

    create(
        { data, options }: {
            data: AnyKeys<T>[];
            options?: CreateOptions;
        }
    ): Promise<HydratedDocument<T>[]>;

    async create(
        { data, options }: {
            data: AnyKeys<T> | AnyKeys<T>[];
            options?: CreateOptions;
        }
    ): Promise<HydratedDocument<T> | HydratedDocument<T>[]> {

        if (Array.isArray(data)) {
            return await this.model.create(data as any, options);
        }
        return await this.model.create(data as any);
    }

    findOne = async (
        filter: QueryFilter<T> = {},
        options: QueryOptions<T> = {}
    ):Promise<HydratedDocument<T>|null> => {
        return await this.model.findOne(filter).setOptions(options);
    };

    findById = async (
        ID: string,
        options: QueryOptions<T> = {}
    ):Promise<HydratedDocument<T>|null> => {
        return await this.model.findById(ID).setOptions(options);
    };

    countDocuments = async (
        filter: QueryFilter<T> = {}
    ): Promise<number> => {
        return await this.model.countDocuments(filter);
    };

    findOneAndDelete = async (filter: QueryFilter<T> = {}):Promise<HydratedDocument<T>|null> => {
        return await this.model.findOneAndDelete(filter);
    };

    // returns the document AFTER the update unless options say otherwise (returnDocument:"before")
    findOneAndUpdate = async (
        filter: QueryFilter<T> = {},
        data: UpdateQuery<T>,
        options: QueryOptions<T> = {}
    ):Promise<HydratedDocument<T>|null> => {
        return await this.model.findOneAndUpdate(filter, data, { returnDocument: "after", ...options });
    };

    paginate = async (
        filter: QueryFilter<T> = {},
        options: IFindOptions = {}
    ):Promise<IPaginatedResult<T>>=> {
        const {
            search,
            searchField,
            sort,
            populate,
            page,
            limit
        } = options;
        const numPage=Math.max(1,Number(page)||1)
        const numLimit=Math.min(50,Math.max(1,Number(limit)||10))

        if (search && searchField) {
            filter = {
                ...filter,
                [searchField]: { $regex: escapeRegex(search), $options: "i" }
            };
        }

        const count = await this.model.countDocuments(filter);

        const totalPages = Math.ceil(count / numLimit);
        const skip = (numPage - 1) * numLimit;

        let query = this.model.find(filter)
            .skip(skip)
            .limit(numLimit);

        if (sort) query = query.sort(sort);
        if (populate) query = query.populate(populate as PopulateOptions);
        const data = await query;

        return {
            dataInfo: {
                count,
                totalPages,
                page:numPage,
                limit:numLimit
            },
            data
        };
    };

    find = async (
        filter: QueryFilter<T> = {},
        options: IFindOptions = {}
    ):Promise<HydratedDocument<T>[]> => {
        const {
            search,
            searchField,
            sort,
            populate
        } = options;

        if (search && searchField) {
            filter = {
                ...filter,
                [searchField]: { $regex: escapeRegex(search), $options: "i" }
            };
        }

        let query = this.model.find(filter)

        if (sort) query = query.sort(sort);
        if (populate) query = query.populate(populate as PopulateOptions);
        return await query.exec();
    };

    updateOne=async({
        filter={},
        update={},
        options
    }:{
        filter:QueryFilter<T>,
        update:UpdateQuery<T>,
        options?:(MongooseUpdateQueryOptions<T> & {upsert?:boolean})|null
    }):Promise<UpdateWriteOpResult>=>{
        return await this.model.updateOne(filter,update,options)
    }
    updateMany=async({
        filter={},
        update={},
        options
    }:{
        filter:QueryFilter<T>,
        update:UpdateQuery<T>,
        options?:(MongooseUpdateQueryOptions<T> & {upsert?:boolean})|null
    }):Promise<UpdateWriteOpResult>=>{
        return await this.model.updateMany(filter,update,options)
    }

    deleteOne=async({
        filter={}
    }:{
        filter:QueryFilter<T>,
    }):Promise<DeleteResult>=>{
        return await this.model.deleteOne(filter)
    }

    deleteMany=async({
        filter={}
    }:{
        filter:QueryFilter<T>,
    }):Promise<DeleteResult>=>{
        return await this.model.deleteMany(filter)
    }
}
