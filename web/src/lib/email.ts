import { Resend } from "resend";
import nodemailer from "nodemailer";

type OutgoingEmail = {
  to: string;
  subject: string;
  html: string;
  attachments?: Array<{ filename: string; content: Buffer }>;
};

async function sendEmail(message: OutgoingEmail) {
  const smtpUser = process.env.SMTP_USER;
  const smtpPassword = process.env.SMTP_APP_PASSWORD;
  if (smtpUser && smtpPassword) {
    const port = Number(process.env.SMTP_PORT || 465);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: smtpUser, pass: smtpPassword },
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || smtpUser,
      ...message,
    });
    return;
  }

  if (process.env.RESEND_API_KEY) {
    if (!process.env.EMAIL_FROM) throw new Error("EMAIL_FROM belum diisi di Vercel");
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.EMAIL_FROM,
      ...message,
    });
    if (error) throw error;
    return;
  }

  throw new Error("Email belum dikonfigurasi. Isi SMTP_USER dan SMTP_APP_PASSWORD atau RESEND_API_KEY dan EMAIL_FROM.");
}

// Development tanpa penyedia email: tampilkan isi email di terminal server.
function printInDev(label: string, value: string) {
  if (process.env.RESEND_API_KEY || (process.env.SMTP_USER && process.env.SMTP_APP_PASSWORD) || process.env.NODE_ENV === "production") return false;
  console.log(`[email dev] ${label}: ${value}`);
  return true;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

export async function sendOrderNotification(email: string | null | undefined, code: string, subject: string, message: string) {
  if (!email) return;
  if (printInDev(`${subject} (${code}) untuk ${email}`, message)) return;
  try {
    await sendEmail({
      to: email,
      subject,
      html: `<div><h2>${escapeHtml(subject)}</h2><p>Nomor pesanan <strong>${escapeHtml(code)}</strong></p><p>${escapeHtml(message)}</p><p>Silakan buka akun Panderman untuk melihat rincian terbaru.</p></div>`,
    });
  } catch (error) {
    console.error("Gagal mengirim pemberitahuan pesanan:", error instanceof Error ? error.message : "kesalahan email");
  }
}

/** FR-30: kirim nota PDF ke email penyewa. Gagal kirim tidak membatalkan pembayaran. */
export async function sendNotaEmail(email: string | null | undefined, code: string, lunas: boolean, pdf: Uint8Array) {
  if (!email) return;
  if (printInDev(`Nota ${lunas ? "lunas" : "DP"} ${code} untuk ${email}`, `${pdf.byteLength} byte PDF`)) return;
  try {
    await sendEmail({
      to: email,
      subject: `Nota ${lunas ? "lunas" : "DP"} pesanan ${code}`,
      html: `<div><h2>Nota ${lunas ? "lunas" : "DP"} Panderman</h2><p>Pembayaran untuk pesanan <strong>${escapeHtml(code)}</strong> sudah kami terima. Nota terlampir dalam format PDF.</p></div>`,
      attachments: [{ filename: `nota-${code}.pdf`, content: Buffer.from(pdf) }],
    });
  } catch (error) {
    console.error("Gagal mengirim nota:", error instanceof Error ? error.message : "kesalahan email");
  }
}

export async function sendOTPEmail(
  email: string,
  otp: string
) {
  if (printInDev(`OTP untuk ${email}`, otp)) return;
  await sendEmail({
    to: email,
    subject: "Kode Verifikasi Panderman",
    html: `
      <div>
        <h2>Kode verifikasi Panderman</h2>
        <p>Gunakan kode OTP berikut untuk melanjutkan. Kode berlaku 5 menit.</p>
        <h1>${otp}</h1>
        <p>Jangan bagikan kode ini kepada siapa pun.</p>
      </div>
    `,
  });

}

export async function sendPasswordResetEmail(email: string, url: string) {
  if (printInDev(`Link reset untuk ${email}`, url)) return;
  await sendEmail({
    to: email,
    subject: "Atur Ulang Password Panderman",
    html: `
      <div>
        <h2>Atur ulang password Panderman</h2>
        <p>Klik tautan di bawah untuk membuat password baru. Tautan ini hanya berlaku sementara.</p>
        <p><a href="${escapeHtml(url)}">Atur ulang password</a></p>
        <p>Jika kamu tidak meminta perubahan ini, abaikan email ini.</p>
      </div>
    `,
  });

}
