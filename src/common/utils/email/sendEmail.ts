import dns from "dns";
import dnsPromises from "dns/promises";
import nodemailer, { SendMailOptions } from "nodemailer";
import { APP_EMAIL, APP_PASSWORD, PROJECT_NAME } from "../../../config/config.service.js";
import { BadRequestException } from "../../exception/app.exception.js";

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const createTransporter = async () => {
    const { address } = await dnsPromises.lookup("smtp.gmail.com", { family: 4 });

    return nodemailer.createTransport({
        host: address,
        port: 465,
        secure: true,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        tls: {
            servername: "smtp.gmail.com",
        },
        auth: {
            user: APP_EMAIL,
            pass: APP_PASSWORD,
        },
    });
};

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

    const transporter = await createTransporter();

    return await transporter.sendMail({
        from: `"${PROJECT_NAME}" <${APP_EMAIL}>`,
        to,
        subject,
        text,
        html,
        attachments
    });
};