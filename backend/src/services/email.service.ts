import nodemailer from 'nodemailer';
import { getFrontendUrl } from '../config/env';

const smtpConfigured = () =>
  Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.MAIL_FROM
  );

let transporter: nodemailer.Transporter | null = null;

/** One pooled SMTP connection for the process instead of one per email. */
const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      pool: true,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

/** Absolute link into the frontend, e.g. appUrl('/claims'). */
export const appUrl = (path: string) => `${getFrontendUrl()}${path}`;

/**
 * Sends a plain-text email. Without SMTP settings the email is printed to
 * the server console outside production, so verification and reset links
 * still work in local development. Returns true only when actually sent.
 */
export const sendEmail = async ({
  to,
  subject,
  text,
}: {
  to: string;
  subject: string;
  text: string;
}): Promise<boolean> => {
  if (!smtpConfigured()) {
    if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
      console.log(`\n[email preview - SMTP not configured]\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    }
    return false;
  }

  await getTransporter().sendMail({ from: process.env.MAIL_FROM, to, subject, text });
  return true;
};

/** Fire-and-forget wrapper: email failures never fail the request. */
export const sendEmailInBackground = (email: Parameters<typeof sendEmail>[0]) => {
  void sendEmail(email).catch((error: unknown) => {
    console.error('Could not send email:', (error as Error).message);
  });
};

export const sendMatchEmail = ({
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
}): Promise<boolean> =>
  sendEmail({
    to: recipientEmail,
    subject: `Possible match found for your lost item: ${lostTitle}`,
    text: `Hi ${recipientName},\n\nA found-item report, "${foundTitle}", may match your lost item, "${lostTitle}". Review it here: ${appUrl(`/items/${itemId}`)}\n\nCampus Lost & Found`,
  });
