import mongoose from "mongoose";
import { DB_URI } from "../config/config.service.js";

export const connectionDB=async()=>{
    await mongoose.connect(DB_URI,{serverSelectionTimeoutMS:10000})
    console.log("connected successfully");
}
