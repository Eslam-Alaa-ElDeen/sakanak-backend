import bcrypt from "bcrypt"
import { createHmac } from "node:crypto"
import { ENCRYPTION_KEY } from "../../config/config.service.js"


export const Hash=async(plainText:string,salt:number):Promise<string>=>{
    const cipherText=await bcrypt.hash(plainText,salt)
    return cipherText;
}
export const Compare=async(plainText:string,cipherText:string):Promise<boolean>=>{
    const match=await bcrypt.compare(plainText,cipherText)
    return match;
}

// same input => same output, used only to look a value up (ex: phone) without decrypting it
export const HashDeterministic=(plainText:string):string=>{
    return createHmac("sha256",ENCRYPTION_KEY).update(plainText).digest("hex")
}
