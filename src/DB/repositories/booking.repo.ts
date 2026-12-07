
import { Model } from "mongoose";

import { Ibooking } from "../../common/interface";
import { MainRepo } from "./main.repo.js";
import { bookingModel } from "../models/booking.model.js";



export  class BookingRepo extends MainRepo<Ibooking> {
    constructor(public readonly model: Model<Ibooking> = bookingModel) {
        super(model);
    }
}
