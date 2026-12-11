// src/modules/telegram/telegram.signups.routes.ts — the teacher panel's
// "Foydalanuvchilar": people who signed up in the bot (name, last name, phone)
// and wait for a teacher. Accepting creates their student account, linked to
// that Telegram, inside the chosen group, and the bot tells them they're in.
//
// Every teacher (and admin) sees every waiting sign-up: whoever accepts first
// takes the student into their own group; the others then get a 409.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { logger } from "../../lib/logger.js";
import { asyncRoute, idSchema, requireAuth, requireRole, validate } from "../../middleware/index.js";
import { assertGroup } from "../../utils/teacherScope.js";
import { newId } from "../../utils/ids.js";
import { unusablePasswordHash } from "../auth/auth.service.js";
import { sendAccepted, sendRejected } from "./telegram.bot.js";

export const telegramSignupsRouter = Router();

const staff = ["TEACHER", "ADMIN"];

const view = (s: {
  id: string;
  telegramId: string;
  telegramUsername: string | null;
  telegramName: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  createdAt: Date;
  updatedAt: Date;
}) => ({
  id: s.id,
  firstName: s.firstName ?? "",
  lastName: s.lastName ?? "",
  phone: s.phone,
  telegramUsername: s.telegramUsername,
  telegramName: s.telegramName,
  createdAt: s.createdAt,
  /** When they finished the questions. */
  completedAt: s.updatedAt,
});

const gone = (res: any) =>
  res.status(409).json({ error: "This user was already accepted or removed", code: "SIGNUP_GONE" });

// Only finished sign-ups (all questions answered), newest first.
telegramSignupsRouter.get(
  "/telegram-signups",
  requireAuth,
  requireRole(...staff),
  asyncRoute(async (_req: any, res: any) => {
    const rows = await prisma.telegramSignup.findMany({
      where: { step: "DONE" },
      orderBy: { updatedAt: "desc" },
      take: 500,
    });
    res.json({ signups: rows.map(view) });
  }),
);

telegramSignupsRouter.get(
  "/telegram-signups/:id",
  requireAuth,
  requireRole(...staff),
  validate(idSchema),
  asyncRoute(async (req: any, res: any) => {
    const row = await prisma.telegramSignup.findFirst({ where: { id: req.params.id, step: "DONE" } });
    if (!row) return gone(res);
    res.json(view(row));
  }),
);

const name = z.string().trim().min(2).max(60);

telegramSignupsRouter.post(
  "/telegram-signups/:id/accept",
  requireAuth,
  requireRole(...staff),
  validate(
    z.object({
      body: z.object({
        groupId: z.string().min(1),
        // The teacher may fix a typo in what the student wrote.
        firstName: name,
        lastName: name,
        phone: z.string().trim().max(32).nullable().optional(),
      }),
      params: z.object({ id: z.string().min(1) }),
      query: z.object({}),
    }),
  ),
  asyncRoute(async (req: any, res: any) => {
    const group = await assertGroup(req, req.body.groupId);
    const passwordHash = await unusablePasswordHash();
    const result = await prisma.$transaction(async (tx) => {
      const signup = await tx.telegramSignup.findFirst({ where: { id: req.params.id, step: "DONE" } });
      if (!signup) return null;
      // Claim it: if two teachers accept at once, only one delete succeeds.
      const claimed = await tx.telegramSignup.deleteMany({ where: { id: signup.id } });
      if (!claimed.count) return null;
      // One Telegram account belongs to one student (as with codes): an old
      // archived account that still holds it lets go, and its sessions end.
      const previous = await tx.user.findMany({ where: { telegramId: signup.telegramId }, select: { id: true } });
      if (previous.length) {
        await tx.refreshToken.updateMany({
          where: { userId: { in: previous.map((u) => u.id) }, viaTelegram: true, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.user.updateMany({
          where: { telegramId: signup.telegramId },
          data: { telegramId: null, telegramUsername: null, updatedAt: new Date() },
        });
      }
      const student = await tx.user.create({
        data: {
          id: newId(),
          email: null,
          passwordHash,
          firstName: req.body.firstName,
          lastName: req.body.lastName,
          phone: req.body.phone || signup.phone,
          role: "STUDENT",
          telegramId: signup.telegramId,
          telegramUsername: signup.telegramUsername,
          updatedAt: new Date(),
        },
      });
      await tx.enrollment.create({
        data: { id: newId(), studentId: student.id, groupId: group.id, status: "ACTIVE" },
      });
      return { student, telegramId: signup.telegramId };
    });
    if (!result) return gone(res);
    logger.info("Telegram signup accepted", { userId: result.student.id, groupId: group.id });
    void sendAccepted(result.telegramId, result.student.firstName, group.name).catch((error) =>
      logger.warn("Signup welcome message failed", { error }),
    );
    res.status(201).json({ studentId: result.student.id });
  }),
);

telegramSignupsRouter.delete(
  "/telegram-signups/:id",
  requireAuth,
  requireRole(...staff),
  validate(idSchema),
  asyncRoute(async (req: any, res: any) => {
    const row = await prisma.telegramSignup.findUnique({ where: { id: req.params.id } });
    if (!row) return gone(res);
    const removed = await prisma.telegramSignup.deleteMany({ where: { id: row.id } });
    if (!removed.count) return gone(res);
    void sendRejected(row.telegramId).catch((error) => logger.warn("Signup rejection message failed", { error }));
    res.status(204).end();
  }),
);
