import { PROJECT_NAME } from "../../../config/config.service.js";

export interface IEmailTemplateOptions {
    title?: string;
    subtitle?: string;
    otp?: string;
    otpExpiry?: string;
    footerText?: string;
}

const escapeHtml = (value: string = ""): string =>
    String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[char]!));

export const emailTemplate = ({
    title = "Confirm email",
    subtitle = "",
    otp = "",
    otpExpiry = "",
    footerText = "If you didn't request this email, you can safely ignore it."
}: IEmailTemplateOptions = {}): string => {
    const year = new Date().getFullYear();

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f8fc; font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
            <td align="center" style="padding:40px 14px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px; background-color:#ffffff; border-radius:16px; overflow:hidden;">
                    <tr>
                        <td style="padding:28px 36px; background-color:#163a58; color:#ffffff; font-size:20px; font-weight:800;">
                            ${escapeHtml(PROJECT_NAME)}
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:36px;">
                            <h1 style="margin:0 0 12px; color:#0f1d2b; font-size:24px;">${escapeHtml(title)}</h1>
                            <p style="margin:0 0 24px; color:#46586a; font-size:15px; line-height:1.7;">${escapeHtml(subtitle)}</p>
                            <p style="margin:0 0 12px; padding:16px 0; text-align:center; background-color:#eef5fc; border-radius:12px; color:#163a58; font-family:'Courier New',monospace; font-size:32px; font-weight:800; letter-spacing:10px;">${escapeHtml(otp)}</p>
                            <p style="margin:0; color:#7a8a99; font-size:13px;">${escapeHtml(otpExpiry)}</p>
                            <p style="margin:6px 0 0; color:#7a8a99; font-size:13px;">Never share this code with anyone.</p>
                            <p style="margin:28px 0 0; color:#9aa7b4; font-size:12px;">${escapeHtml(footerText)}</p>
                        </td>
                    </tr>
                    <tr>
                        <td align="center" style="padding:18px; background-color:#f5f8fc; color:#9aa7b4; font-size:11px;">
                            &copy; ${year} ${escapeHtml(PROJECT_NAME)}. This is an automated email, please don't reply to it.
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`;
};
