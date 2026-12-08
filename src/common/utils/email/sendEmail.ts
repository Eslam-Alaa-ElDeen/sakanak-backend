import { APP_EMAIL, BREVO_API_KEY, PROJECT_NAME } from "../../../config/config.service.js";
import { BadRequestException } from "../../exception/app.exception.js";

interface SendEmailParams {
    to?: string | string[];
    subject?: string;
    html?: string;
    text?: string;
    attachments?: Array<{
        filename?: string;
        content?: string | Buffer;
        path?: string;
        contentType?: string;
    }>;
}

export const sendEmail = async ({
    to,
    subject,
    html,
    text,
    attachments = []
}: SendEmailParams) => {
    try {
        if (!to) {
            throw new BadRequestException("missing email recipient");
        }

        const apiKey = BREVO_API_KEY || process.env.BREVO_API_KEY;
        if (!apiKey) {
            throw new Error("Missing BREVO_API_KEY");
        }

        const recipients = Array.isArray(to)
            ? to.map((email) => ({ email }))
            : [{ email: to }];

        const brevoAttachments = attachments
            .filter((item) => item?.content && item?.filename)
            .map((item) => ({
                name: item.filename,
                content: Buffer.isBuffer(item.content)
                    ? item.content.toString("base64")
                    : String(item.content),
            }));

        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            headers: {
                "accept": "application/json",
                "api-key": apiKey,
                "content-type": "application/json",
            },
            body: JSON.stringify({
                sender: {
                    name: PROJECT_NAME || "Sakanak",
                    email: APP_EMAIL,
                },
                to: recipients,
                ...(subject && { subject }),
                ...(html && { htmlContent: html }),
                ...(text && { textContent: text }),
                ...(brevoAttachments.length > 0 && { attachment: brevoAttachments }),
            }),
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(`Brevo API Error (${response.status}): ${JSON.stringify(errorData)}`);
        }

        const data = await response.json();
        console.log("Email sent successfully via Brevo API:", data);
        return data;
    } catch (err) {
        console.error("Error while sending mail via Brevo:", err);
        throw err;
    }
};