import { database } from "../box-office/store.js";
import { getApp } from "firebase-admin/app";
import { createPredictService } from "./service.js";
export function createPredictHandler(
  factory = () => {
    const db = database();
    return createPredictService({ db, authApp: getApp() });
  },
) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Authorization");
    if (!["GET", "POST"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed." });
    }
    try {
      const service = factory(),
        query =
          req.query ||
          Object.fromEntries(
            new URL(req.url, "https://filmee.local").searchParams,
          );
      if (req.method === "GET") {
        const action = query.action || "discovery";
        if (action === "discovery")
          return res.status(200).json(await service.discovery());
        if (action === "movie")
          return res
            .status(200)
            .json(await service.movie(String(query.movie || "")));
        if (action === "averages")
          return res.status(200).json(await service.averages(
            String(query.movies || "").split(","),
            { includeTotal: query.total === "1" },
          ));
        const account = await service.identity(req);
        if (action === "own")
          return res.status(200).json(
            await service.owned(
              account,
              String(query.movies || "")
                .split(",")
                .filter(Boolean),
            ),
          );
        if (action === "mine")
          return res
            .status(200)
            .json(await service.mine(account, query.cursor));
        if (action === "community")
          return res
            .status(200)
            .json(
              await service.community(
                account,
                String(query.movie || ""),
                query.cursor,
              ),
            );
        return res.status(400).json({ error: "Unknown prediction action." });
      }
      const raw =
        typeof req.body === "string"
          ? req.body
          : JSON.stringify(req.body || {});
      if (raw.length > 12000)
        return res.status(413).json({ error: "Request too large." });
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return res.status(400).json({ error: "Invalid request." });
      }
      if (!body || Array.isArray(body) || typeof body !== "object")
        return res.status(400).json({ error: "Invalid request." });
      const account = await service.identity(req, {
        deleting: body.action === "delete-account-data",
      });
      if (body.action === "delete-account-data") {
        if (Object.keys(body).length !== 1)
          return res.status(400).json({ error: "Invalid deletion request." });
        return res.status(200).json(await service.deleteAccountData(account));
      }
      if (body.action === "submit")
        return res.status(200).json(await service.submit(account, body));
      if (body.action === "configure")
        return res.status(200).json(await service.configure(account, body));
      return res.status(400).json({ error: "Unknown prediction action." });
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 503;
      if (status === 429) res.setHeader("Retry-After", "60");
      return res.status(status).json({
        ...(error.diagnostic ? { code: error.diagnostic } : {}),
        error:
          status === 503
            ? "Predictions are temporarily unavailable. Your draft is preserved."
            : error.message,
      });
    }
  };
}
