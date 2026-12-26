import { get, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { SetupError } from "../host/setup-error.js";

const host = "127.0.0.1";
const retryMilliseconds = 250;
const answerMilliseconds = 5_000;

function listenOnce(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const fail = (error: Error) => {
      server.off("listening", listening);
      reject(error);
    };
    const listening = () => {
      server.off("error", fail);
      resolve((server.address() as AddressInfo).port);
    };
    server.once("error", fail).once("listening", listening).listen(port, host);
  });
}

/**
 * Listens on 127.0.0.1 and returns the port. A port in use is tried again for `patience` milliseconds, in which a
 * dashboard that ends gives it up; one that stays in use, or any other failure, is a setup error.
 */
export async function listen(server: Server, port: number, patience: number, signal?: AbortSignal): Promise<number> {
  const until = Date.now() + patience;
  for (;;) {
    try {
      return await listenOnce(server, port);
    } catch (error) {
      const { code, message } = error as NodeJS.ErrnoException;
      if (code !== "EADDRINUSE" || Date.now() >= until || signal?.aborted === true) throw new SetupError(`The dashboard cannot listen on ${host}:${port}: ${message}`);
      await delay(retryMilliseconds);
    }
  }
}

/** Whether what listens on the port serves a dashboard's page. */
export function servesDashboard(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const request = get({ host, port, path: "/", agent: false, signal: AbortSignal.timeout(answerMilliseconds) }, (response) => {
      let page = "";
      response.setEncoding("utf8").on("data", (text: string) => {
        page += text;
        // Whatever else answers there may never end its page.
        if (page.length > 64 * 1024) request.destroy();
      }).on("end", () => resolve(page.includes('<meta name="dashboard-token"'))).on("error", () => resolve(false)).on("close", () => resolve(false));
    });
    request.on("error", () => resolve(false));
  });
}
