// Test-only reverse proxy for qa/e2e.py --signin-race. It reproduces a slow network on purpose:
// after GET /__qa/arm, the answer to the next secure-mode renewal is held back until a sign-in
// has been answered (or 2.5 s pass), so the renewal's cookie would land after the sign-in's.
const http = require("node:http");
const [listen, target] = process.argv.slice(2).map(Number);
let armed = false;
const waiting = [];
const say = (line) => process.stdout.write(line + "\n");
http
  .createServer((req, res) => {
    if (req.url === "/__qa/arm") {
      armed = true;
      res.end("armed");
      return;
    }
    const parts = [];
    req.on("data", (part) => parts.push(part));
    req.on("end", () => {
      const body = Buffer.concat(parts);
      const up = http.request(
        { host: "127.0.0.1", port: target, method: req.method, path: req.url, headers: req.headers },
        (answer) => {
          const forward = () => {
            res.writeHead(answer.statusCode, answer.headers);
            answer.pipe(res);
          };
          if (armed && req.url === "/api/assessment/session" && body.includes('"refresh"')) {
            armed = false;
            const since = Date.now();
            const release = (why) => {
              clearTimeout(timer);
              say(`renewal ${answer.statusCode} held ${Date.now() - since} ms, released by ${why}`);
              forward();
            };
            const timer = setTimeout(() => {
              waiting.length = 0;
              release("timeout");
            }, 2500);
            waiting.push(() => release("sign-in"));
          } else if (req.url === "/api/auth/sign-in/email") {
            // Headers first (the browser stores the sign-in cookies), then any held renewal,
            // then the body, so the page only continues after both cookies have landed.
            const chunks = [];
            answer.on("data", (chunk) => chunks.push(chunk));
            answer.on("end", () => {
              const headers = { ...answer.headers };
              delete headers["transfer-encoding"];
              const text = Buffer.concat(chunks);
              headers["content-length"] = String(text.length);
              res.writeHead(answer.statusCode, headers);
              res.flushHeaders();
              say(`sign-in ${answer.statusCode}, renewals waiting ${waiting.length}`);
              for (const release of waiting.splice(0)) release();
              setTimeout(() => res.end(text), 200);
            });
          } else forward();
        },
      );
      up.on("error", () => {
        res.statusCode = 502;
        res.end();
      });
      up.end(body);
    });
  })
  .listen(listen, "127.0.0.1", () => say("proxy ready"));
