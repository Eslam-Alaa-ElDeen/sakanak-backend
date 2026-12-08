import { Model } from "mongoose";

import { Ifaq } from "../../common/interface";
import { MainRepo } from "./main.repo.js";
import { faqModel } from "../models/faq.model.js";



export  class FaqRepo extends MainRepo<Ifaq> {
    constructor(public readonly model: Model<Ifaq> = faqModel) {
        super(model);
    }
}
