import { initHttp, setupAll, iteration, sharedThresholds } from "./lib.js";
initHttp();
// 10 -> 25 -> 50 -> 100 -> 200 VUs, ~2 min per step (30 s climb + 90 s hold).
const step = (target) => [{ duration: "30s", target }, { duration: "90s", target }];
export const options = {
  stages: [...step(10), ...step(25), ...step(50), ...step(100), ...step(200), { duration: "20s", target: 0 }],
  thresholds: sharedThresholds, // aborts on >10% errors or p95 > 3 s (after 60 s)
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};
export const setup = setupAll;
export default iteration;
