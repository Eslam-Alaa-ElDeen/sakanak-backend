import { Model } from "mongoose";

import { Igroup } from "../../common/interface";
import { MainRepo } from "./main.repo.js";
import { groupModel } from "../models/group.model.js";



export  class GroupRepo extends MainRepo<Igroup> {
    constructor(public readonly model: Model<Igroup> = groupModel) {
        super(model);
    }
}
