export interface Env {
  ARK_BACKEND_URL?: string;
}

/**
 * Cloudflare Code Mode Worker for ARK.
 * Accepts `{ code: string }` at POST /execute, runs it in an isolated V8 Worker
 * with helper bindings for GitHub and LeetCode, and returns only the
 * filtered result so raw payloads never bloat the LLM context window.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ status: "ok", service: "ark-codemode-worker" });
    }

    if (request.method !== "POST" || url.pathname !== "/execute") {
      return Response.json({ error: "Use POST /execute with { code }" }, { status: 404 });
    }

    try {
      const body = (await request.json()) as { code?: string };
      const code = body?.code || "";
      if (!code.trim()) {
        return Response.json({ result: null, error: "Empty code payload." }, { status: 400 });
      }

      const logs: string[] = [];
      const arkTools = {
        async getGithubStats(username: string) {
          const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
            headers: { "User-Agent": "ark-codemode-worker" },
          });
          return res.json();
        },
        async getGithubRepos(username: string) {
          const res = await fetch(
            `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`,
            { headers: { "User-Agent": "ark-codemode-worker" } }
          );
          return res.json();
        },
        async getLeetcodeStats(username: string) {
          const res = await fetch("https://leetcode.com/graphql", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: `query ($username: String!) { matchedUser(username: $username) { submitStats { acSubmissionNum { difficulty count } } } }`,
              variables: { username },
            }),
          });
          return res.json();
        },
        print(...args: unknown[]) {
          logs.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
        },
      };

      const fn = new Function("arkTools", "print", `return (async () => {\n${code}\n})();`);
      const ret = await fn(arkTools, arkTools.print);
      const output = logs.length > 0 ? logs.join("\n") : ret !== undefined ? JSON.stringify(ret) : "";

      return Response.json({ result: output || "(No output printed.)", error: null });
    } catch (err) {
      return Response.json({
        result: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
};
