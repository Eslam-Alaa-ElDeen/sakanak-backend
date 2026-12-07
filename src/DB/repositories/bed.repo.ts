
import { Model } from "mongoose";

import { Ibed } from "../../common/interface";
import { MainRepo } from "./main.repo.js";
import { bedModel } from "../models/bed.model.js";



export  class BedRepo extends MainRepo<Ibed> {
    constructor(public readonly model: Model<Ibed> = bedModel) {
        super(model);
    }
}
