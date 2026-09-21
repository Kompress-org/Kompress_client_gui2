import { showStartupError } from "./lib/startupError";

void import("./main").catch(showStartupError);
