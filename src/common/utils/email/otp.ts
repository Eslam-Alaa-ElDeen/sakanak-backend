import {randomInt}from "node:crypto"

export const otp_key=(email:string, action:string = "ConfirmEmail")=>{
    return `User::${email}::${action}::OTP`
}

export const otp_key_trails=(email:string, action:string)=>{
    return `User::${email}::${action}::trails::OTP`
}

export const otp_key_attempts=(email:string, action:string)=>{
    return `User::${email}::${action}::attempts::OTP`
}

export const createOTP=()=>{
    return randomInt(100000,1000000).toString()
}
