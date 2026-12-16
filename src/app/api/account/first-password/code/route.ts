// The legacy first-login OTP endpoint is retired. Never send to a college inbox.
export function POST() {
  return new Response(null, { status: 410 });
}
