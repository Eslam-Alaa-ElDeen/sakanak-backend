
import { Model } from "mongoose";

import { Iuser } from "../../common/interface";
import { MainRepo } from "./main.repo.js";
import { userModel } from "../models/user.model.js";



export  class UserRepo extends MainRepo<Iuser> {
    constructor(public readonly model: Model<Iuser> = userModel) {
        super(model);
    }
}
