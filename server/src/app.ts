import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";
import express, { type ErrorRequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { parseAmount } from "./amount.ts";
import { UserError } from "./errors.ts";
import { createRate } from "./rate.ts";
import { agencyRecord } from "./record.ts";
import { MAX_BATCH, type Ledger } from "./types.ts";

const address = z.string().refine((value) => StrKey.isValidEd25519PublicKey(value), {
  message: "Enter a full Stellar address. It starts with G and has 56 characters.",
});
const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const count = z.number().int().positive();

const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create"),
    caller: address,
    worker: address,
    role: z.string().trim().min(1, "Enter the worker's role.").max(40, "Keep the role under 40 characters."),
    wage: z.string().transform((text, ctx) => {
      const units = parseAmount(text);
      if (units) return units;
      ctx.addIssue({ code: "custom", message: "Enter a wage above zero, like 50 or 50.25." });
      return z.NEVER;
    }),
    periodSeconds: count.min(60),
    graceSeconds: z.number().int().nonnegative(),
    totalMonths: count.max(60, "A job can run for up to 60 months."),
    coverMonths: count,
  }),
  z.object({ type: z.enum(["pay", "claim", "close", "give_notice"]), caller: address, id }),
  z.object({
    type: z.literal("pay_many"),
    caller: address,
    ids: z.array(id).min(1).max(MAX_BATCH, `You can pay up to ${MAX_BATCH} workers at once.`)
      .transform((ids) => ids.toSorted((a, b) => a - b)),
  }),
  z.object({ type: z.literal("top_up"), caller: address, id, months: count.max(60) }),
  z.object({ type: z.literal("enable_token"), caller: address }),
]);

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new UserError(result.error.issues[0]?.message ?? "Check the details and try again.");
}

export function createApp(ledger: Ledger, getRate = createRate()) {
  const app = express();
  app.disable("x-powered-by");
  // Hosts like Render sit in front of the app, so trust their one proxy for client IPs.
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/config", (_req, res) => {
    res.json(ledger.config());
  });

  app.get("/api/passes", async (req, res) => {
    const who = req.query.address === undefined ? null : parse(address, req.query.address);
    const passes = await ledger.passes();
    res.json(who ? passes.filter((pass) => pass.agency === who || pass.worker === who) : passes);
  });

  app.get("/api/passes/:id", async (req, res) => {
    res.json(await ledger.pass(parse(id, req.params.id)));
  });

  app.get("/api/agencies/:address", async (req, res) => {
    const agency = parse(address, req.params.address);
    res.json(agencyRecord(agency, await ledger.passes(), Math.floor(Date.now() / 1000)));
  });

  app.get("/api/rate", async (_req, res) => {
    res.json({ rate: await getRate() });
  });

  app.get("/api/wallets/:address", async (req, res) => {
    res.json(await ledger.wallet(parse(address, req.params.address)));
  });

  const writes = rateLimit({ windowMs: 60_000, limit: 60, message: { error: "Too many requests. Wait a minute." } });

  // `xdr` is the transaction for the wallet to sign, or null if already done.
  app.post("/api/actions", writes, async (req, res) => {
    res.json({ xdr: await ledger.prepare(parse(actionSchema, req.body)) });
  });

  app.post("/api/submit", writes, async (req, res) => {
    const { xdr } = parse(z.object({ xdr: z.string().min(1) }), req.body);
    res.json({ hash: await ledger.submit(xdr) });
  });

  app.use("/api", () => {
    throw new UserError("Not found.", 404);
  });

  // In production the API also serves the built React app (npm run build).
  const site = fileURLToPath(new URL("../../web/dist", import.meta.url));
  if (existsSync(site)) {
    app.use(express.static(site, { index: false, maxAge: "1h" }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(`${site}/index.html`));
  }

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof UserError) {
      res.status(error.status).json({ error: error.message });
    } else if (error?.type === "entity.parse.failed" || error?.type === "entity.too.large") {
      res.status(400).json({ error: "The request couldn't be read." });
    } else {
      console.error(error);
      res.status(500).json({ error: "The Stellar network couldn't be reached. Try again in a moment." });
    }
  };
  app.use(onError);
  return app;
}
