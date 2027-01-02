
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { generateRandomString, symmetricEncrypt } from "better-auth/crypto";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP, twoFactor } from "better-auth/plugins";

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
    // Keputusan tim: pelanggan mengisi OTP sekali saat daftar, sesudah itu cukup password.
    // Akun yang belum sempat verifikasi diminta OTP saat login berikutnya.
    requireEmailVerification: true,
    async sendResetPassword({ user, url }) {
      await sendPasswordResetEmail(user.email, url);
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
  },

  // Plugin emailOTP dipakai hanya untuk verifikasi email. Login tanpa password ditutup
  // supaya admin tidak bisa melewati password.
  disabledPaths: ["/sign-in/email-otp"],

  hooks: {
    // FR-03: OTP tiap login hanya untuk admin. Penanda 2FA disamakan dengan peran sebelum password diperiksa,
    // karena akun lama bisa masih menyala walau pelanggan, dan admin yang diangkat lewat database bisa masih mati.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email" || typeof ctx.body?.email !== "string") return;
      const email = ctx.body.email.toLowerCase();
      await prisma.user.updateMany({
        where: { email, role: "admin", twoFactorEnabled: false },
        data: { twoFactorEnabled: true },
      });
      await prisma.user.updateMany({
        where: { email, role: { not: "admin" }, twoFactorEnabled: true },
        data: { twoFactorEnabled: false },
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
    emailOTP({
      overrideDefaultEmailVerification: true,
      expiresIn: 5 * 60,
      allowedAttempts: 5,
      async sendVerificationOTP({ email, otp }) {
        await sendOTPEmail(email, otp);
      },
    }),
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
