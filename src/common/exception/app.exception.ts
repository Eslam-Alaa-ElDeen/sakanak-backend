

export class AppException extends Error{
    constructor (message:string,public status:number,cause?:unknown){
        super(message,{cause})
        this.name=this.constructor.name;
        Error.captureStackTrace(this,this.constructor)
    }
}

export class BadRequestException extends AppException{
    constructor(message:string="Bad Request",cause?:unknown){
        super(message,400,cause)
    }
}

export class NotFoundException extends AppException{
    constructor(message:string="Not Found",cause?:unknown){
        super(message,404,cause)
    }
}

export class UnauthorizedException extends AppException{
    constructor(message:string="Unauthorized",cause?:unknown){
        super(message,401,cause)
    }
}

export class ForbiddenException extends AppException{
    constructor(message:string="Forbidden",cause?:unknown){
        super(message,403,cause)
    }
}

export class ConflictException extends AppException{
    constructor(message:string="Conflict",cause?:unknown){
        super(message,409,cause)
    }
}

export class InternalServerErrorException extends AppException{
    constructor(message:string="Internal Server Error",cause?:unknown){
        super(message,500,cause)
    }
}

export class TooManyRequestsException extends AppException{
    constructor(message:string="Too Many Requests",cause?:unknown){
        super(message,429,cause)
    }
}

export class ServiceUnavailableException extends AppException{
    constructor(message:string="Service Unavailable",cause?:unknown){
        super(message,503,cause)
    }
}
