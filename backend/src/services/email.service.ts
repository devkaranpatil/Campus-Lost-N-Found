/**
 * Implements reusable backend business logic for email.service.ts.
 *
 * File: backend/src/services/email.service.ts
 */

import nodemailer from 'nodemailer';

const smtpConfigured = () =>
  Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.MAIL_FROM
  );

export const sendMatchEmail = async ({
  recipientEmail,
  recipientName,
  lostTitle,
  foundTitle,
  itemId,
}: {
  recipientEmail: string;
  recipientName: string;
  lostTitle: string;
  foundTitle: string;
  itemId: string;
}): Promise<boolean> => {
  if (!smtpConfigured()) return false;

  const port = Number(process.env.SMTP_PORT);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim();
  const itemUrl = `${frontendUrl}/items/${itemId}`;

  await transporter.sendMail({
    from: process.env.MAIL_FROM,
    to: recipientEmail,
    subject: `Possible match found for your lost item: ${lostTitle}`,
    text: `Hi ${recipientName},\n\nA found-item report, "${foundTitle}", may match your lost item, "${lostTitle}". Review it here: ${itemUrl}\n\nCampus Lost & Found`,
  });
  return true;
};
