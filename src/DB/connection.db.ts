import mongoose from "mongoose";
import { DB_URI_PROD } from "../config/config.service.js";

export const connectionDB=async()=>{
    await mongoose.connect(DB_URI_PROD,{serverSelectionTimeoutMS:10000})
    console.log("connected successfully");
}
