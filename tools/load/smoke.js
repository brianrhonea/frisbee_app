import { initHttp, setupAll, iteration, scenarioErrors } from "./lib.js";
initHttp();
export const options = {
  stages: [{ duration: "10s", target: 3 }, { duration: "40s", target: 5 }, { duration: "10s", target: 0 }],
  thresholds: {
    http_req_failed: [{ threshold: "rate<0.05", abortOnFail: true }],
    ok_duration: ["p(95)<2000"],
    scenario_errors: ["count==0"],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};
export const setup = setupAll;
export default iteration;
