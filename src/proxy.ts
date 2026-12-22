// Runs before every request, including files. There is deliberately no matcher: whatever is not
// allowed is refused.
//
// Listening only on this computer keeps other devices out, but not the owner's own browser: a
// foreign website can point its own name at 127.0.0.1 ("DNS rebinding") and read the answer as
// if it were its own. The browser still sends the website's name as the host, so it is checked.

import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/lib/config/env";
import { isKnownHost } from "@/lib/config/known-hosts";

export function proxy(request: NextRequest) {
  if (isKnownHost(request.headers.get("host"), getEnv().ALLOWED_HOSTS)) {
    return NextResponse.next();
  }
  return new NextResponse("Host name not allowed", { status: 403 });
}
