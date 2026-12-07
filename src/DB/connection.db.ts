import dns from "dns";
dns.setServers(["8.8.8.8", "8.8.4.4"]);

import mongoose from "mongoose";
import { DB_URI_PROD } from "../config/config.service.js";

export const connectionDB=async()=>{
    try {
        await mongoose.connect(DB_URI_PROD)
        console.log("connected successfully");
    } catch (error) {
        console.log("fail to connect ",error);
        
    }
}
