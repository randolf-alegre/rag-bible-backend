import { Router } from "express";
import { listTopQuestions } from "../services/faq.service.js";
import { answerQuestion } from "../services/question.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { FAQ_RATE_LIMIT, QUESTION_RATE_LIMIT, rateLimit } from "../utils/rateLimit.js";

const MAX_QUESTION_LENGTH = 500;

export const questionRouter = Router();

questionRouter.get(
  "/",
  rateLimit("faqs", FAQ_RATE_LIMIT),
  asyncHandler(async (_req, res) => {
    const questions = await listTopQuestions();
    res.json({ questions });
  }),
);

questionRouter.post(
  "/",
  rateLimit("questions", QUESTION_RATE_LIMIT),
  asyncHandler(async (req, res) => {
    const question = req.body?.question;
    if (typeof question !== "string" || question.trim().length === 0) {
      res.locals.footprint = { outcome: "rejected" };
      res.status(400).json({ message: "Question is required" });
      return;
    }

    const trimmed = question.trim();
    if (trimmed.length > MAX_QUESTION_LENGTH) {
      res.locals.footprint = { outcome: "rejected" };
      res.status(400).json({ message: "Question is too long" });
      return;
    }

    const answer = await answerQuestion(trimmed);
    res.locals.footprint = {
      question: trimmed.length > 300 ? `${trimmed.slice(0, 300)}…` : trimmed,
      outcome: answer.reused ? "reused" : answer.passages?.length ? "answered" : "unknown",
      passages: answer.passages?.length ?? 0,
    };
    res.json({
      answer: answer.answer,
      ...(answer.passages ? { passages: answer.passages } : {}),
    });
  }),
);
