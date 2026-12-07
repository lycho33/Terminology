import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

function runCommand(program, args, options, input) {
  const result = exec(program, args, options);
  if (input !== undefined) {
    result.child.stdin.on("error", () => {});
    result.child.stdin.end(input);
  }
  return result;
}

export function createGitHub(repository, { run = runCommand } = {}) {
  const root = "repos/" + repository;

  async function request(path) {
    const { stdout } = await run("gh", ["api", path], { timeout: 30_000, maxBuffer: 4_000_000 });
    return JSON.parse(stdout);
  }

  async function post(path, fields) {
    const { stdout } = await run(
      "gh", ["api", path, "--method", "POST", "--input", "-"],
      { timeout: 30_000 }, JSON.stringify(fields),
    );
    const result = JSON.parse(stdout);
    return { url: result.html_url };
  }

  async function pages(path) {
    const { stdout } = await run(
      "gh", ["api", path, "--paginate", "--slurp"],
      { timeout: 30_000, maxBuffer: 8_000_000 },
    );
    return JSON.parse(stdout).flat();
  }

  return {
    async viewer() {
      const user = await request("user");
      return user.login;
    },
    async list() {
      const pulls = await pages(root + "/pulls?state=open&per_page=100");
      return pulls.map(({ number, title }) => ({ number, title }));
    },
    async read(number) {
      const pr = await request(root + "/pulls/" + number);
      return {
        number: pr.number,
        title: pr.title,
        body: pr.body ?? "",
        url: pr.html_url,
        state: pr.state,
        head: pr.head.sha,
        base: pr.base.sha,
        sameRepository: pr.head.repo?.full_name === repository,
      };
    },
    files(number) {
      return pages(root + "/pulls/" + number + "/files?per_page=100");
    },
    postLine(number, { body, head, path, line, side }) {
      return post(root + "/pulls/" + number + "/comments", {
        body, commit_id: head, path, line, side,
      });
    },
    postOverall(number, { body }) {
      return post(root + "/issues/" + number + "/comments", { body });
    },
  };
}

export function diffLines(patch = "") {
  const lines = [];
  let before, after;
  for (const row of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row);
    if (hunk) {
      before = Number(hunk[1]);
      after = Number(hunk[2]);
    } else if (before !== undefined) {
      if (row.startsWith("+")) lines.push({ side: "RIGHT", line: after++, changed: true });
      if (row.startsWith("-")) lines.push({ side: "LEFT", line: before++, changed: true });
      if (row.startsWith(" ")) {
        lines.push({ side: "RIGHT", line: after++, changed: false });
        before++;
      }
    }
  }
  return lines;
}
