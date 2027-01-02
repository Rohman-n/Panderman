
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { generateRandomString, symmetricEncrypt } from "better-auth/crypto";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins";

import { prisma } from "@/lib/prisma";
import { sendOTPEmail, sendPasswordResetEmail } from "@/lib/email";

export const auth = betterAuth({
  appName: "Panderman",

  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,

  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),

  // NFR-04: timeout 30 menit tanpa aktivitas. Tiap dipakai (maks. sekali per 5 menit) masa berlakunya diperpanjang.
  session: {
    expiresIn: 60 * 30,
    updateAge: 60 * 5,
  },

  emailAndPassword: {
    enabled: true,
    // Keputusan tim: pelanggan tidak perlu OTP. Setelah daftar langsung ke halaman masuk, tanpa login otomatis.
    requireEmailVerification: false,
    autoSignIn: false,
    async sendResetPassword({ user, url }) {
      await sendPasswordResetEmail(user.email, url);
    },
  },

  hooks: {
    // FR-03: OTP wajib untuk semua admin, termasuk yang dijadikan admin langsung lewat database.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email" || typeof ctx.body?.email !== "string") return;
      await prisma.user.updateMany({
        where: { email: ctx.body.email.toLowerCase(), role: "admin", twoFactorEnabled: false },
        data: { twoFactorEnabled: true },
      });
    }),
  },

  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: false,
      },
      phone: {
        type: "string",
        required: false,
      },
    },
  },

  plugins: [
    twoFactor({
      issuer: "Panderman",
      // Admin diminta OTP di setiap login, jadi perangkat tidak pernah diingat.
      trustDeviceMaxAge: 0,
      totpOptions: { disable: true },
      accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 15 * 60 },
      otpOptions: {
        period: 5,
        allowedAttempts: 5,
        async sendOTP({ user, otp }, ctx) {
          // Hitungan gagal dan kunci akun disimpan di baris TwoFactor, yang belum tentu ada untuk admin.
          if (ctx) {
            const key = ctx.context.secretConfig;
            const secret = await symmetricEncrypt({ key, data: generateRandomString(32) });
            const backupCodes = await symmetricEncrypt({ key, data: "[]" });
            await prisma.twoFactor.upsert({
              where: { userId: user.id },
              update: {},
              create: { userId: user.id, secret, backupCodes, verified: false },
            });
          }
          await sendOTPEmail(user.email, otp);
        },
      },
    }),
  ],
});
