import nodemailer, { SendMailOptions } from "nodemailer";
import { APP_EMAIL, APP_PASSWORD, PROJECT_NAME } from "../../../config/config.service.js";
import { BadRequestException } from "../../exception/app.exception.js";

const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: APP_EMAIL,
        pass: APP_PASSWORD
    }
});

export const sendEmail = async ({
    to,
    subject,
    html,
    text,
    attachments = []
}: {
    to?: string | string[];
    subject?: string;
    html?: string;
    text?: string;
    attachments?: SendMailOptions["attachments"];
}) => {
    if (!to) {
        throw new BadRequestException("missing email recipient");
    }

    return await transporter.sendMail({
        from: `"${PROJECT_NAME}" <${APP_EMAIL}>`,
        to,
        subject,
        text,
        html,
        attachments
    });
};
