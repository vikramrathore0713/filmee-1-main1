import { createPredictHandler } from "../server/predict/handler.js";
export const config = { maxDuration: 30 };
const serve = createPredictHandler();
export default async function handler(req, res) {
  return serve(req, res);
}
