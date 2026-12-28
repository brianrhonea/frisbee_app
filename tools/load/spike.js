import { initHttp, setupAll, iteration, sharedThresholds } from "./lib.js";
initHttp();
export const options = {
  stages: [{ duration: "30s", target: 150 }, { duration: "1m", target: 150 }, { duration: "20s", target: 0 }],
  thresholds: sharedThresholds,
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};
export const setup = setupAll;
export default iteration;
