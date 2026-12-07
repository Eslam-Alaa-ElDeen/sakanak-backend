
import { Model } from "mongoose";

import { Iproperty } from "../../common/interface";
import { MainRepo } from "./main.repo.js";
import { propertyModel } from "../models/property.model.js";



export  class PropertyRepo extends MainRepo<Iproperty> {
    constructor(public readonly model: Model<Iproperty> = propertyModel) {
        super(model);
    }
}
