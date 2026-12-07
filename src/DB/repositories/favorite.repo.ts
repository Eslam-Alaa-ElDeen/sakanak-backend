
import { Model } from "mongoose";

import { Ifavorite } from "../../common/interface";
import { MainRepo } from "./main.repo.js";
import { favoriteModel } from "../models/favorite.model.js";



export  class FavoriteRepo extends MainRepo<Ifavorite> {
    constructor(public readonly model: Model<Ifavorite> = favoriteModel) {
        super(model);
    }
}
