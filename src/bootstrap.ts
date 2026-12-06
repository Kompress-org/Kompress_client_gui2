import { showStartupError } from "@/shared/utils/startupError";

void import("./main").catch(showStartupError);
