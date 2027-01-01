var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};

// tools/v2/hosts/online-install.mjs
import {
  readFileSync as readFileSync17,
  mkdirSync as mkdirSync14,
  mkdtempSync as mkdtempSync4,
  existsSync as existsSync18,
  realpathSync as realpathSync8,
  readdirSync as readdirSync8,
  rmSync as rmSync4
} from "node:fs";
import { join as join22, resolve as resolve13, isAbsolute as isAbsolute17, dirname as dirname15, relative as relative6, sep as sep5, basename as basename8 } from "node:path";
import { homedir as homedir11, tmpdir as tmpdir4 } from "node:os";
import { pathToFileURL as pathToFileURL3 } from "node:url";

// tools/v2/hosts/installer-log.mjs
import { AsyncLocalStorage } from "node:async_hooks";
import { channel } from "node:diagnostics_channel";
import { spawnSync as spawnSync2 } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, writeFileSync, lstatSync } from "node:fs";
import { basename, join as join2 } from "node:path";
import { homedir } from "node:os";

// packages/agent-core/src/process-capture.mjs
import { spawnSync } from "node:child_process";
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmdirSync,
  statSync,
  unlinkSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
function captureSync(file2, args, options2 = {}) {
  if (process.platform !== "win32") return spawnSync(file2, args, options2);
  const directory = mkdtempSync(join(tmpdir(), "asam-capture-"));
  const paths2 = ["stdout", "stderr"].map((name2) => join(directory, name2));
  const descriptors = [];
  try {
    for (const path of paths2) descriptors.push(openSync(path, "wx", 384));
    const result = spawnSync(file2, args, {
      ...options2,
      stdio: ["ignore", ...descriptors]
    });
    for (const fd of descriptors.splice(0)) closeSync(fd);
    const limit = options2.maxBuffer ?? 1024 * 1024;
    if (paths2.some((path) => statSync(path).size > limit)) {
      result.error ??= Object.assign(new Error("Captured output exceeded maxBuffer"), {
        code: "ENOBUFS"
      });
      result.stdout = result.stderr = options2.encoding ? "" : Buffer.alloc(0);
    } else {
      [result.stdout, result.stderr] = paths2.map(
        (path) => readFileSync(path, options2.encoding || void 0)
      );
    }
    result.output = [null, result.stdout, result.stderr];
    return result;
  } finally {
    for (const fd of descriptors) closeSync(fd);
    for (const path of paths2) {
      try {
        unlinkSync(path);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    rmdirSync(directory);
  }
}

// tools/v2/hosts/installer-log.mjs
var native = channel("asam-ui.installer.native");
var active = new AsyncLocalStorage();
function nativeLog(command, args) {
  if (!native.hasSubscribers) return () => {
  };
  const startedAt = (/* @__PURE__ */ new Date()).toISOString();
  const started = Date.now();
  let finished2 = false;
  return (result) => {
    if (finished2) return;
    finished2 = true;
    native.publish({
      phase: "native",
      command,
      args,
      startedAt,
      finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
      durationMs: Date.now() - started,
      exitCode: result.status ?? null,
      signal: result.signal ?? null,
      stopRequested: result.stopRequested || void 0,
      stdout: result.stdout?.toString() || "",
      stderr: result.stderr?.toString() || "",
      error: result.error?.stack || null
    });
  };
}
function loggedCall(invoke, command, args, options2) {
  const finish = nativeLog(command, args);
  try {
    const result = invoke(command, args, options2);
    finish(result);
    return result;
  } catch (error) {
    finish({ error });
    throw error;
  }
}
var loggedSpawnSync = (command, args, options2) => loggedCall(spawnSync2, command, args, options2);
var loggedCaptureSync = (command, args, options2) => loggedCall(captureSync, command, args, options2);
function installationLog(directory) {
  const runId = randomUUID();
  const bootstrapRunId = /^[a-f0-9]{32}$/.test(process.env.ASAM_INSTALL_BOOTSTRAP_RUN_ID || "") ? process.env.ASAM_INSTALL_BOOTSTRAP_RUN_ID : void 0;
  const started = Date.now();
  const file2 = join2(directory, "EXECUTION.jsonl");
  const aliases = /* @__PURE__ */ new Map([[homedir(), "<home>"]]);
  let sequence = 0;
  let warning;
  const text = (value) => {
    let result = String(value);
    for (const [value2, label] of [...aliases].sort((a, b) => b[0].length - a[0].length))
      result = result.split(value2).join(label).split(value2.replaceAll("\\", "/")).join(label);
    return result.replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g,
      "<redacted>"
    ).replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9+/_.=:-]+/gi, "<redacted>").replace(
      /(\b(?:set[-_]?cookie|cookie)["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'[^']*'|[^\r\n]*)/gi,
      "$1<redacted>"
    ).replace(
      /(["']?(?:[\w.-]*(?:token|password|passwd|secret|authorization|api[_-]?key|auth[_-]?key|_auth)[\w.-]*)["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'[^']*'|[^\s,;}]+)/gi,
      '$1"<redacted>"'
    ).replace(/https?:\/\/[^\s"'<>]+/g, (url) => {
      try {
        const parsed = new URL(url);
        return `${parsed.origin}${parsed.pathname}${parsed.search ? "?<redacted>" : ""}`;
      } catch {
        return "<url>";
      }
    }).replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "<email>");
  };
  const clean = (value, key = "") => {
    if (/token|password|passwd|secret|authorization|cookie|api[_-]?key|^env$|^config(?:uration)?$|credentials/i.test(
      key
    ))
      return "<redacted>";
    if (typeof value === "string") {
      if (value === runId) return value;
      try {
        return JSON.stringify(clean(JSON.parse(value)));
      } catch {
        return text(value);
      }
    }
    if (Array.isArray(value)) return value.map((item) => clean(item));
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([name2, item]) => [name2, clean(item, name2)])
      );
    return value;
  };
  const record2 = (event) => {
    try {
      appendFileSync(
        file2,
        JSON.stringify({
          runId,
          sequence: ++sequence,
          at: (/* @__PURE__ */ new Date()).toISOString(),
          ...clean(event)
        }) + "\n",
        { mode: 384 }
      );
    } catch (error) {
      warning ||= error.code || "INSTALL_LOG_WRITE_FAILED";
    }
  };
  const listen = (event) => {
    if (active.getStore() !== runId) return;
    const args = event.args.map(
      (arg, index) => index && ["-e", "-Command"].includes(event.args[index - 1]) ? "<script>" : arg
    );
    let stdout = event.args.includes("config") && event.args.includes("list") ? "<configuration listing omitted>" : event.stdout;
    if (event.args.includes("plugin") && event.args.includes("list")) {
      try {
        const listed = JSON.parse(event.stdout);
        stdout = JSON.stringify({
          marketplaces: listed.marketplaces?.filter(
            (item) => item.name === "asam-ui-local"
          ),
          installed: listed.installed?.filter(
            (item) => item.pluginId === "asam-ui-development@asam-ui-local"
          )
        });
      } catch {
        stdout = "<unrelated plugin listing omitted>\n" + event.stdout.split(/\r?\n/).filter((line) => /@asam-ui\/dsh-development/.test(line)).join("\n");
      }
    }
    record2({
      ...event,
      command: basename(event.command),
      args,
      stdout,
      stdoutBytes: Buffer.byteLength(event.stdout),
      stderrBytes: Buffer.byteLength(event.stderr)
    });
  };
  return {
    runId,
    file: file2,
    clean,
    record: record2,
    alias(value, label) {
      if (value && typeof value === "string") aliases.set(value, `<${label}>`);
    },
    async run(callback) {
      native.subscribe(listen);
      try {
        return await active.run(runId, callback);
      } finally {
        native.unsubscribe(listen);
      }
    },
    async step(phase, callback) {
      const started2 = Date.now();
      record2({ phase, status: "started" });
      try {
        const value = await callback();
        record2({ phase, status: "completed", durationMs: Date.now() - started2 });
        return value;
      } catch (error) {
        record2({
          phase,
          status: "failed",
          durationMs: Date.now() - started2,
          error: error.stack,
          ...error.preserved ? { preserved: error.preserved } : {}
        });
        throw error;
      }
    },
    snapshot(paths2) {
      return Object.fromEntries(
        Object.entries(paths2).map(([name2, path]) => {
          try {
            const info = lstatSync(path);
            return [
              name2,
              {
                exists: true,
                symlink: info.isSymbolicLink(),
                bytes: info.size,
                modifiedAt: info.mtime.toISOString()
              }
            ];
          } catch (error) {
            return [
              name2,
              error.code === "ENOENT" ? { exists: false } : { observationError: error.code }
            ];
          }
        })
      );
    },
    writeReceipt(receipt) {
      writeFileSync(
        join2(directory, "INSTALLATION.json"),
        JSON.stringify(
          clean({
            ...receipt,
            bootstrapRunId,
            runId,
            executionLog: file2,
            logWarning: warning,
            finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
            durationMs: Date.now() - started
          }),
          null,
          2
        ) + "\n",
        { mode: 384 }
      );
    }
  };
}

// tools/v2/hosts/online-install.mjs
import { createInterface as createInterface2 } from "node:readline/promises";
import { createRequire } from "node:module";
import { createHash as createHash9 } from "node:crypto";
import { isDeepStrictEqual as isDeepStrictEqual4 } from "node:util";
import { setImmediate as yieldToTerminal } from "node:timers/promises";

// tools/v2/hosts/release-manifest.mjs
import { createHash as createHash2, createPublicKey, verify as verifySignature } from "node:crypto";
import { open, readFile, lstat, copyFile, unlink, rmdir } from "node:fs/promises";
import { constants as constants2 } from "node:fs";
import { dirname as dirname2, join as join4, basename as basename3 } from "node:path";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

// tools/v2/hosts/download-paths.mjs
import {
  constants,
  copyFileSync,
  linkSync,
  lstatSync as lstatSync2,
  mkdirSync,
  mkdtempSync as mkdtempSync2,
  readFileSync as readFileSync2,
  readdirSync,
  rmSync
} from "node:fs";
import { join as join3, win32, posix, extname, isAbsolute, basename as basename2, normalize, dirname } from "node:path";
import { randomUUID as randomUUID2, createHash } from "node:crypto";
import { homedir as homedir2 } from "node:os";
import { spawnSync as spawnSync3 } from "node:child_process";
var windowsDownloadsScript = [
  "$ErrorActionPreference = 'Stop'",
  "[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)",
  "if (-not ('ASAM.DownloadFolders' -as [type])) { $asamDeclaration = '[DllImport(' + [char]34 + 'shell32.dll' + [char]34 + ')] public static extern int SHGetKnownFolderPath(ref System.Guid id, uint flags, System.IntPtr token, out System.IntPtr path);'; Add-Type -MemberDefinition $asamDeclaration -Name DownloadFolders -Namespace ASAM }",
  "$asamFolderId = [Guid]'374DE290-123F-4565-9164-39C4925E467B'",
  "$asamFolderPath = [IntPtr]::Zero",
  "try { $asamFolderResult = [ASAM.DownloadFolders]::SHGetKnownFolderPath([ref]$asamFolderId, 0, [IntPtr]::Zero, [ref]$asamFolderPath); [Runtime.InteropServices.Marshal]::ThrowExceptionForHR($asamFolderResult); [Runtime.InteropServices.Marshal]::PtrToStringUni($asamFolderPath) } finally { if ($asamFolderPath -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::FreeCoTaskMem($asamFolderPath) } }"
].join("; ");
var resolvedWindowsDownloads;
function windowsDownloads() {
  if (resolvedWindowsDownloads) return resolvedWindowsDownloads;
  const result = spawnSync3(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", windowsDownloadsScript],
    { encoding: "utf8", windowsHide: true, timeout: 3e4 }
  );
  if (result.status !== 0) throw Error("SYSTEM_DOWNLOADS_RESOLUTION_FAILED");
  resolvedWindowsDownloads = result.stdout.trim();
  return resolvedWindowsDownloads;
}
function systemDownloads({
  platform = process.platform,
  home = homedir2(),
  resolveWindows = windowsDownloads
} = {}) {
  if (!["win32", "darwin"].includes(platform)) throw Error("DOWNLOADS_PLATFORM_UNSUPPORTED");
  const paths2 = platform === "win32" ? win32 : posix;
  const directory = platform === "win32" ? resolveWindows() : paths2.join(home, "Downloads");
  if (!paths2.isAbsolute(directory) || directory.includes("${") || /[\r\n\0]/.test(directory))
    throw Error("SYSTEM_DOWNLOADS_RESOLUTION_FAILED");
  return directory;
}
function installerDownloads(root = normalize(systemDownloads())) {
  const name2 = basename2(root);
  const alreadyScoped = process.platform === "win32" ? name2.toUpperCase() === "ASAM-UI" : name2 === "ASAM-UI";
  const directory = alreadyScoped ? root : join3(root, "ASAM-UI");
  if (!alreadyScoped) {
    try {
      mkdirSync(directory, { recursive: true, mode: 448 });
      if (!lstatSync2(directory).isDirectory())
        throw Error("ASAM_DOWNLOAD_DIRECTORY_CONFLICT");
    } catch (cause) {
      throw Error(
        `\u65E0\u6CD5\u4F7F\u7528\u5B89\u88C5\u5668\u4E0B\u8F7D\u76EE\u5F55\uFF1A${directory}\u3002\u8BF7\u68C0\u67E5\u540C\u540D\u6587\u4EF6\u3001\u76EE\u5F55\u94FE\u63A5\u548C\u5199\u5165\u6743\u9650\u3002`,
        { cause }
      );
    }
  }
  return directory;
}
function createDownloadStage(kind, { downloads = installerDownloads() } = {}) {
  assertDownloadRoot(downloads);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(kind)) throw Error("DOWNLOAD_CATEGORY_INVALID");
  mkdirSync(downloads, { recursive: true, mode: 448 });
  return mkdtempSync2(join3(downloads, `.asam-${kind}-`));
}
function createInstallerLogStage(downloads = installerDownloads()) {
  if (process.platform !== "win32") return createDownloadStage("installer", { downloads });
  const logs = join3(downloads, "logs");
  try {
    mkdirSync(logs, { recursive: true, mode: 448 });
    if (!lstatSync2(logs).isDirectory()) throw Error("ASAM_DOWNLOAD_DIRECTORY_CONFLICT");
    return createDownloadStage("installer", { downloads: logs });
  } catch (cause) {
    throw Error(`\u65E0\u6CD5\u4F7F\u7528\u5B89\u88C5\u65E5\u5FD7\u76EE\u5F55\uFF1A${logs}\u3002\u8BF7\u68C0\u67E5\u540C\u540D\u6587\u4EF6\u3001\u76EE\u5F55\u94FE\u63A5\u548C\u5199\u5165\u6743\u9650\u3002`, {
      cause
    });
  }
}
var downloadDirectoryScan = [
  "const fs = require('node:fs');",
  "try {",
  "  process.stdout.write(JSON.stringify({ entries: fs.readdirSync(process.argv[1]) }));",
  "} catch (error) {",
  "  process.stdout.write(JSON.stringify({ code: error.code || 'UNKNOWN' }));",
  "  process.exitCode = 2;",
  "}"
].join("\n");
function downloadDirectoryEntries(directory) {
  if (process.platform !== "darwin") return readdirSync(directory);
  const result = spawnSync3(process.execPath, ["-e", downloadDirectoryScan, directory], {
    encoding: "utf8",
    timeout: 1e4,
    killSignal: "SIGKILL",
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true
  });
  if (result.error?.code === "ETIMEDOUT")
    throw Error("DOWNLOAD_CACHE_SCAN_TIMEOUT: \u8BFB\u53D6\u5B89\u88C5\u7F13\u5B58\u76EE\u5F55\u8D85\u65F6\uFF0C\u539F\u6587\u4EF6\u5DF2\u4FDD\u7559\uFF0C\u8BF7\u53CD\u9988\u5B89\u88C5\u65E5\u5FD7\u3002");
  if (result.error) throw result.error;
  let response2;
  try {
    response2 = JSON.parse(result.stdout);
  } catch (cause) {
    throw Error("DOWNLOAD_CACHE_SCAN_FAILED", { cause });
  }
  if (result.status !== 0)
    throw Error(`DOWNLOAD_CACHE_SCAN_FAILED: ${response2.code || "UNKNOWN"}`);
  if (!Array.isArray(response2.entries) || response2.entries.some((name2) => typeof name2 !== "string"))
    throw Error("DOWNLOAD_CACHE_SCAN_FAILED");
  return response2.entries;
}
function downloadFilePath(name2, { downloads, sha256, bytes: bytes2, reuseByContent = false } = {}) {
  const systemRoot = downloads === void 0 ? normalize(systemDownloads()) : void 0;
  if (systemRoot !== void 0) downloads = installerDownloads(systemRoot);
  assertDownloadRoot(downloads);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,180}$/.test(name2)) throw Error("DOWNLOAD_FILENAME_INVALID");
  mkdirSync(downloads, { recursive: true, mode: 448 });
  const extension = extname(name2), stem = name2.slice(0, name2.length - extension.length);
  if (sha256 !== void 0 || bytes2 !== void 0) {
    if (!/^[a-f0-9]{64}$/.test(sha256 || "") || !Number.isSafeInteger(bytes2) || bytes2 < 1)
      throw Error("DOWNLOAD_PIN_INVALID");
    const hashTail = sha256.slice(-16);
    const pinnedStem = `${stem}-${hashTail}`;
    const pinned = join3(downloads, pinnedStem + extension);
    if (matchesDownload(pinned, sha256, bytes2)) return pinned;
    const suffix = new RegExp(`-${hashTail}(?:-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})?$`);
    const previous = downloadDirectoryEntries(downloads).filter((entry) => {
      if (entry === pinnedStem + extension) return false;
      if (reuseByContent) return true;
      if (extname(entry) !== extension) return false;
      const candidate = basename2(entry, extension);
      return candidate.startsWith(pinnedStem + "-") && suffix.test(candidate);
    }).map((entry) => join3(downloads, entry));
    const verified = [pinned, ...previous].find(
      (candidate) => matchesDownload(candidate, sha256, bytes2)
    );
    if (verified) return verified;
    if (!downloadOccupied(pinned)) {
      if (systemRoot && systemRoot === dirname(downloads))
        reuseLegacyDownload(join3(systemRoot, basename2(pinned)), pinned, { sha256, bytes: bytes2 });
      if (!downloadOccupied(pinned) || matchesDownload(pinned, sha256, bytes2)) return pinned;
    }
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const file2 = join3(
      downloads,
      `${stem}-${sha256 ? `${sha256.slice(-16)}-` : ""}${randomUUID2()}${extension}`
    );
    if (!downloadOccupied(file2)) return file2;
  }
  throw Error("DOWNLOAD_FILENAME_COLLISION");
}
function reuseLegacyDownload(legacy, destination, { sha256, bytes: bytes2 }) {
  if (!matchesDownload(legacy, sha256, bytes2)) return;
  const stage = createDownloadStage("reuse", { downloads: dirname(destination) });
  const incoming = join3(stage, "verified.download");
  try {
    copyFileSync(legacy, incoming, constants.COPYFILE_EXCL);
    if (matchesDownload(incoming, sha256, bytes2))
      publishVerifiedDownload(incoming, destination, { sha256, bytes: bytes2 });
  } catch (error) {
    if (!["ENOENT", "EEXIST", "EACCES", "EPERM"].includes(error.code)) throw error;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
function retainVerifiedDownload(name2, staged, { downloads, sha256, bytes: bytes2 }) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const path = downloadFilePath(name2, { downloads, sha256, bytes: bytes2 });
    try {
      publishVerifiedDownload(staged, path, { sha256, bytes: bytes2 });
      return path;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  throw Error("DOWNLOAD_FILENAME_COLLISION");
}
function publishExclusive(staged, destination) {
  try {
    linkSync(staged, destination);
  } catch (error) {
    const unsupported = ["ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EPERM", "EXDEV", "EMLINK"];
    if (!unsupported.includes(error.code) && !(process.platform === "win32" && error.code === "EISDIR"))
      throw error;
    copyFileSync(staged, destination, constants.COPYFILE_EXCL);
  }
}
function publishVerifiedDownload(staged, destination, { sha256, bytes: bytes2 }) {
  try {
    publishExclusive(staged, destination);
  } catch (error) {
    if (error.code !== "EEXIST" || !matchesDownload(destination, sha256, bytes2)) throw error;
  }
}
function matchesDownload(path, sha256, bytes2) {
  try {
    const stat = lstatSync2(path);
    return stat.isFile() && stat.size === bytes2 && createHash("sha256").update(readFileSync2(path)).digest("hex") === sha256;
  } catch (error) {
    if (!["ENOENT", "EACCES", "EPERM"].includes(error.code)) throw error;
    return false;
  }
}
function downloadOccupied(path) {
  try {
    lstatSync2(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    if (["EACCES", "EPERM"].includes(error.code)) return true;
    throw error;
  }
}
function assertDownloadRoot(directory) {
  if (typeof directory !== "string" || !isAbsolute(directory) || directory.includes("${") || /[\r\n\0]/.test(directory))
    throw Error("SYSTEM_DOWNLOADS_RESOLUTION_FAILED");
}

// tools/v2/hosts/release-manifest.mjs
function checkedUrl(value, allowHttp) {
  const url = new URL(value);
  if (url.username || url.password || url.hash || url.protocol !== "https:" && !(allowHttp && url.protocol === "http:"))
    throw Error("RELEASE_URL_UNSUPPORTED");
  return url;
}
async function response(url, { allowHttp = false, signal, maxBytes }) {
  let current = checkedUrl(url, allowHttp);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const result = await new Promise((resolve14, reject) => {
      const request = current.protocol === "https:" ? httpsRequest : httpRequest;
      const outgoing = request(current, {
        signal: AbortSignal.any([AbortSignal.timeout(6e4), ...signal ? [signal] : []]),
        headers: { "Accept-Encoding": "identity" }
      }, (incoming) => {
        incoming.on("error", () => {
        });
        resolve14(incoming);
      });
      outgoing.on("error", reject);
      outgoing.end();
    });
    if ([301, 302, 303, 307, 308].includes(result.statusCode)) {
      result.destroy();
      if (!result.headers.location) throw Error("RELEASE_REDIRECT_INVALID");
      const next = checkedUrl(new URL(result.headers.location, current), allowHttp);
      if (current.protocol === "https:" && next.protocol !== "https:")
        throw Error("RELEASE_REDIRECT_DOWNGRADE");
      current = next;
      continue;
    }
    if (result.statusCode < 200 || result.statusCode >= 300) {
      result.destroy();
      throw Error(`RELEASE_HTTP_${result.statusCode}`);
    }
    if (Number(result.headers["content-length"]) > maxBytes) {
      result.destroy();
      throw Error("RELEASE_DOWNLOAD_TOO_LARGE");
    }
    return result;
  }
  throw Error("RELEASE_REDIRECT_LIMIT");
}
async function readBounded(url, options2, incoming) {
  options2.progress?.(0, true);
  const result = await response(url, options2);
  let file2;
  const chunks = [];
  let length = 0;
  try {
    file2 = await open(incoming, "wx", 384);
    for await (const bytes2 of result) {
      length += bytes2.length;
      if (length > options2.maxBytes) throw Error("RELEASE_DOWNLOAD_TOO_LARGE");
      await file2.writeFile(bytes2);
      chunks.push(bytes2);
      options2.progress?.(length);
    }
  } finally {
    result.destroy();
    await file2?.close();
  }
  options2.progress?.(length, true);
  return Buffer.concat(chunks, length);
}
function transferProgress(onProgress, phase, message, totalBytes) {
  if (!onProgress) return;
  let last = 0;
  return (receivedBytes, force = false) => {
    const now = Date.now();
    if (!force && now - last < 1e3) return;
    last = now;
    onProgress({ phase, message, receivedBytes, totalBytes });
  };
}
async function loadRelease({
  url,
  publicKey,
  allowHttp = false,
  signal,
  downloadRoot,
  stage,
  onProgress
} = {}) {
  checkedUrl(url, allowHttp);
  const options2 = { allowHttp, signal, maxBytes: 1024 * 1024 };
  const directory = stage ?? createDownloadStage("release", { downloads: downloadRoot });
  const incomingManifest = join4(directory, "release.json");
  const incomingSignature = join4(directory, "release.json.sig");
  try {
    const bytes2 = await readBounded(
      url,
      {
        ...options2,
        progress: transferProgress(onProgress, "manifest-download", "\u6B63\u5728\u8BFB\u53D6\u53D1\u884C\u6E05\u5355\u2026")
      },
      incomingManifest
    );
    const signature = await readBounded(
      `${url}.sig`,
      {
        ...options2,
        maxBytes: 8192,
        progress: transferProgress(onProgress, "signature-download", "\u6B63\u5728\u8BFB\u53D6\u53D1\u884C\u7B7E\u540D\u2026")
      },
      incomingSignature
    );
    onProgress?.({ phase: "manifest-verification", message: "\u6B63\u5728\u6821\u9A8C\u53D1\u884C\u6E05\u5355\u7B7E\u540D\u2026" });
    const verified = verifyReleaseBytes(bytes2, signature, { publicKey, allowHttp });
    const urlId = createHash2("sha256").update(url).digest("hex").slice(-16);
    const manifestFile = retainVerifiedDownload(`release-${urlId}.json`, incomingManifest, {
      downloads: downloadRoot,
      sha256: verified.sha256,
      bytes: bytes2.length
    });
    const signatureFile = retainVerifiedDownload(
      `release-${urlId}.json.sig`,
      incomingSignature,
      {
        downloads: downloadRoot,
        sha256: createHash2("sha256").update(signature).digest("hex"),
        bytes: signature.length
      }
    );
    await unlink(incomingManifest).catch(() => {
    });
    await unlink(incomingSignature).catch(() => {
    });
    if (!stage) await rmdir(directory).catch(() => {
    });
    return { ...verified, downloadFiles: { manifest: manifestFile, signature: signatureFile } };
  } catch (error) {
    error.preserved = directory;
    throw error;
  }
}
function verifyReleaseBytes(bytes2, signature, { publicKey, allowHttp = false }) {
  if (bytes2.length > 1024 * 1024 || signature.length > 8192)
    throw Error("RELEASE_DOWNLOAD_TOO_LARGE");
  const key = createPublicKey(publicKey);
  if (key.asymmetricKeyType !== "rsa" || key.asymmetricKeyDetails.modulusLength < 2048 || !verifySignature(
    "RSA-SHA256",
    bytes2,
    key,
    Buffer.from(signature.toString("utf8").trim(), "base64")
  ))
    throw Error("RELEASE_SIGNATURE_INVALID");
  const manifest = JSON.parse(bytes2.toString("utf8"));
  if (manifest.schemaVersion !== 1 || !/^[\w.-]{1,80}$/.test(manifest.release ?? "") || !Array.isArray(manifest.artifacts) || !manifest.artifacts.length || manifest.artifacts.length > 100)
    throw Error("RELEASE_MANIFEST_INVALID");
  const identities = /* @__PURE__ */ new Set();
  for (const artifact of manifest.artifacts) {
    const id3 = `${artifact.host}/${artifact.platform}/${artifact.arch}`;
    if (!["codex", "workbuddy", "harness", "installer"].includes(artifact.host) || !["win32", "darwin", "linux", "any"].includes(artifact.platform) || !["x64", "arm64", "any"].includes(artifact.arch) || identities.has(id3) || !Number.isSafeInteger(artifact.bytes) || artifact.bytes <= 0 || artifact.bytes > 512 * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(artifact.sha256 ?? ""))
      throw Error("RELEASE_ARTIFACT_INVALID");
    checkedUrl(artifact.url, allowHttp);
    identities.add(id3);
  }
  return { manifest, sha256: createHash2("sha256").update(bytes2).digest("hex") };
}
async function loadLocalRelease({ directory, publicKey, allowHttp = false }) {
  return verifyReleaseBytes(
    await readFile(join4(directory, "release.json")),
    await readFile(join4(directory, "release.json.sig")),
    { publicKey, allowHttp }
  );
}
async function copyLocalArtifact(artifact, directory, destination, { stage, onProgress } = {}) {
  const name2 = basename3(new URL(artifact.url).pathname);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name2))
    throw Error("RELEASE_LOCAL_FILENAME_UNSUPPORTED");
  const source = join4(directory, name2);
  const stat = await lstat(source);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== artifact.bytes)
    throw Error("RELEASE_SIZE_MISMATCH");
  if (await reusableDownload(artifact, destination)) {
    const bytes2 = await readFile(source);
    if (bytes2.length !== artifact.bytes) throw Error("RELEASE_SIZE_MISMATCH");
    if (createHash2("sha256").update(bytes2).digest("hex") !== artifact.sha256)
      throw Error("RELEASE_HASH_MISMATCH");
    onProgress?.({ phase: "reused", message: "\u5DF2\u6821\u9A8C\u5E76\u590D\u7528\u672C\u5730\u5B89\u88C5\u5305\u3002" });
    return destination;
  }
  return stageArtifact(artifact, destination, stage, async (incoming) => {
    await copyFile(source, incoming, constants2.COPYFILE_EXCL);
    const bytes2 = await readFile(incoming);
    if (bytes2.length !== artifact.bytes) throw Error("RELEASE_SIZE_MISMATCH");
    if (createHash2("sha256").update(bytes2).digest("hex") !== artifact.sha256)
      throw Error("RELEASE_HASH_MISMATCH");
  });
}
function selectArtifact(manifest, host, platform = process.platform, arch = process.arch) {
  const matches = manifest.artifacts.filter(
    (entry) => entry.host === host && (entry.platform === platform || entry.platform === "any") && (entry.arch === arch || entry.arch === "any")
  );
  if (matches.length !== 1) throw Error("RELEASE_PLATFORM_NOT_SUPPORTED");
  return matches[0];
}
async function downloadArtifact(artifact, destination, { allowHttp = false, signal, stage, onProgress } = {}) {
  checkedUrl(artifact.url, allowHttp);
  if (await reusableDownload(artifact, destination)) {
    onProgress?.({ phase: "reused", message: "\u5DF2\u6821\u9A8C\u5E76\u590D\u7528\u672C\u5730\u5B89\u88C5\u5305\u3002" });
    return destination;
  }
  const progress = transferProgress(
    onProgress,
    "package-download",
    "\u6B63\u5728\u4E0B\u8F7D\u5B89\u88C5\u5305\u2026",
    artifact.bytes
  );
  progress?.(0, true);
  const result = await response(artifact.url, { allowHttp, signal, maxBytes: artifact.bytes });
  try {
    return await stageArtifact(artifact, destination, stage, async (incoming) => {
      const file2 = await open(incoming, "wx", 384);
      const hash4 = createHash2("sha256");
      let length = 0;
      try {
        for await (const bytes2 of result) {
          length += bytes2.length;
          if (length > artifact.bytes) throw Error("RELEASE_SIZE_MISMATCH");
          hash4.update(bytes2);
          await file2.writeFile(bytes2);
          progress?.(length, length === artifact.bytes);
        }
        onProgress?.({
          phase: "package-verification",
          message: "\u6B63\u5728\u6838\u5BF9\u4E0B\u8F7D\u5927\u5C0F\u548C SHA256\u2026"
        });
        if (length !== artifact.bytes || hash4.digest("hex") !== artifact.sha256)
          throw Error("RELEASE_HASH_MISMATCH");
      } finally {
        await file2.close();
      }
    });
  } finally {
    result.destroy();
  }
}
async function stageArtifact(artifact, destination, stage, writeVerified) {
  const directory = stage ?? createDownloadStage("artifact", { downloads: dirname2(destination) });
  const incoming = join4(directory, "artifact.download");
  try {
    await writeVerified(incoming);
    publishVerifiedDownload(incoming, destination, artifact);
  } catch (error) {
    error.preserved = directory;
    throw error;
  }
  await unlink(incoming).catch(() => {
  });
  if (!stage) await rmdir(directory).catch(() => {
  });
  return destination;
}
async function reusableDownload(artifact, destination) {
  try {
    const stat = await lstat(destination);
    if (stat.isFile() && !stat.isSymbolicLink() && stat.size === artifact.bytes && createHash2("sha256").update(await readFile(destination)).digest("hex") === artifact.sha256)
      return true;
    throw Object.assign(Error("DOWNLOAD_FILE_ALREADY_EXISTS"), { code: "EEXIST" });
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

// tools/v2/hosts/harness-install.mjs
import {
  cpSync,
  copyFileSync as copyFileSync2,
  existsSync as existsSync2,
  mkdirSync as mkdirSync2,
  readFileSync as readFileSync4,
  realpathSync,
  readdirSync as readdirSync2,
  lstatSync as lstatSync4,
  mkdtempSync as mkdtempSync3,
  rmSync as rmSync2,
  writeFileSync as writeFileSync3,
  openSync as openSync2,
  closeSync as closeSync2,
  unlinkSync as unlinkSync3,
  renameSync as renameSync2
} from "node:fs";
import { basename as basename4, join as join6, resolve, isAbsolute as isAbsolute3, dirname as dirname4, relative, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { spawn, spawnSync as spawnSync4 } from "node:child_process";
import { randomUUID as randomUUID4, createHash as createHash4 } from "node:crypto";

// tools/v2/hosts/harness-compatibility.mjs
var harnessVersion = "0.2.2-rc.1";
var harnessRc5Version = "0.2.2-rc.5";
var harnessPackageTargets = Object.freeze([
  harnessVersion,
  "0.2.2-rc.2",
  harnessRc5Version
]);
var knownHarnessVersions = Object.freeze(["0.2.1-rc.3", ...harnessPackageTargets]);
var supportedHarnessVersions = Object.freeze(
  knownHarnessVersions.filter(
    (version) => version !== harnessRc5Version || process.platform === "win32" && process.arch === "x64" || process.platform === "darwin" && process.arch === "arm64"
  )
);

// tools/v2/hosts/appledouble.mjs
function isAppleDouble(bytes2) {
  if (bytes2.length < 38 || bytes2.length > 16 * 1024 * 1024 || bytes2.readUInt32BE(0) !== 333319 || bytes2.readUInt32BE(4) !== 131072)
    return false;
  const count = bytes2.readUInt16BE(24), end = 26 + count * 12;
  if (count < 1 || count > 2 || end > bytes2.length) return false;
  const ids = /* @__PURE__ */ new Set(), ranges = [];
  for (let i = 26; i < end; i += 12) {
    const id3 = bytes2.readUInt32BE(i), start = bytes2.readUInt32BE(i + 4), size = bytes2.readUInt32BE(i + 8);
    if (![2, 9].includes(id3) || ids.has(id3) || start < end || start + size > bytes2.length || id3 === 9 && size < 32)
      return false;
    ids.add(id3);
    if (size) ranges.push([start, start + size]);
  }
  if (!ids.has(9)) return false;
  let cursor = end;
  for (const [start, stop] of ranges.sort((a, b) => a[0] - b[0])) {
    if (start < cursor || bytes2.subarray(cursor, start).some((value) => value !== 0))
      return false;
    cursor = stop;
  }
  return cursor === bytes2.length;
}

// tools/v2/hosts/harness-environment.mjs
import { win32 as win322, posix as posix2 } from "node:path";
function harnessEnvironment(env = process.env, platform = process.platform) {
  const result = { ...env };
  const valueAt = (name2) => {
    const keys = Object.keys(env).filter((key) => key.toLowerCase() === name2.toLowerCase());
    const values = [...new Set(keys.map((key) => env[key]).filter(Boolean))];
    if (values.length > 1) throw Error(`HARNESS_PNPM_ENV_CONFLICT: ${name2}`);
    return values[0];
  };
  const native3 = (name2, value) => {
    if (value && !(platform === "win32" ? win322.isAbsolute(value) : posix2.isAbsolute(value) && !/^(?:[a-z]:|\\\\|\/\/)/i.test(value)))
      throw Error(
        `HARNESS_FOREIGN_RUNTIME_PATH: ${name2}; \u8BF7\u5728\u672C\u6B21\u8FDB\u7A0B\u6307\u5B9A\u672C\u673A\u5DF2\u6709\u7684\u7EDD\u5BF9\u8DEF\u5F84\u3002`
      );
  };
  for (const name2 of ["PNPM_HOME", "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_STATE_HOME"])
    native3(name2, valueAt(name2));
  for (const name2 of ["store_dir", "cache_dir", "state_dir"]) {
    const legacy = valueAt(`npm_config_${name2}`), current = valueAt(`pnpm_config_${name2}`);
    native3(`npm_config_${name2}`, legacy);
    native3(`pnpm_config_${name2}`, current);
    if (!current && legacy) result[`pnpm_config_${name2}`] = legacy;
  }
  return result;
}

// tools/v2/hosts/harness-install.mjs
import { tmpdir as tmpdir2 } from "node:os";

// tools/v2/hosts/harness-store-recovery.mjs
import {
  existsSync,
  lstatSync as lstatSync3,
  readFileSync as readFileSync3,
  renameSync,
  unlinkSync as unlinkSync2,
  writeFileSync as writeFileSync2
} from "node:fs";
import { dirname as dirname3, isAbsolute as isAbsolute2, join as join5 } from "node:path";
import { createHash as createHash3, randomUUID as randomUUID3 } from "node:crypto";
import { homedir as homedir3 } from "node:os";
var harnessRecoveryProbeArgs = Object.freeze([
  "--config.ignore-pnpmfile=true",
  "--config.config-dependencies=false",
  "--config.pm-on-fail=ignore",
  "--config.runtime-on-fail=ignore",
  "--config.runtime=false",
  "--config.manage-package-manager-versions=false",
  "--config.strict-ssl=true"
]);
var storageKeys = /* @__PURE__ */ new Set([
  "storedir",
  "cachedir",
  "statedir",
  "cache",
  "globaldir",
  "globalbindir",
  "useragent",
  "registry"
]);
var nativeWorkspace = Buffer.from(
  "packages:\n  - .\n\nnodeLinker: hoisted\nautoInstallPeers: false\n"
);
var nativeBundles = ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"];
var bundleOwner = "@asam-ui/dsh-development";
var configFiles = [
  ".npmrc",
  "pnpm-workspace.yaml",
  ".pnpmfile.cjs",
  ".pnpmfile.mjs",
  ".pnpmfile.js",
  "pnpmfile.cjs",
  "pnpmfile.mjs"
];
function present(path) {
  try {
    lstatSync3(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}
function workspaceBytes(profile) {
  const path = join5(profile, "pnpm-workspace.yaml");
  if (!present(path)) return null;
  const bytes2 = regularFile(path);
  if (!bytes2.equals(nativeWorkspace))
    throw Error("HARNESS_STORE_RECOVERY_PROFILE_CONFIG_PRESENT");
  return bytes2;
}
function sameBytes(path, before) {
  try {
    return before ? present(path) && regularFile(path).equals(before) : !present(path);
  } catch {
    return false;
  }
}
function assertProfileConfiguration(profile, user) {
  for (let path = profile; ; path = dirname3(path)) {
    for (const name2 of configFiles) {
      const file2 = join5(path, name2);
      if (name2 === ".npmrc" && user && file2 === join5(user, ".npmrc")) continue;
      if (!present(file2)) continue;
      if (path === profile && name2 === "pnpm-workspace.yaml" && regularFile(file2).equals(nativeWorkspace))
        continue;
      throw Error("HARNESS_STORE_RECOVERY_PROFILE_CONFIG_PRESENT");
    }
    if (dirname3(path) === path) break;
  }
}
function manifestBeforeRecovery(profile) {
  const bytes2 = regularFile(join5(profile, "package.json"));
  const manifest = JSON.parse(bytes2);
  const bundles = manifest.dsh?.profile?.bundles;
  if (!Array.isArray(bundles) || bundles.length && JSON.stringify(bundles) !== JSON.stringify(nativeBundles) || [
    "scripts",
    "pnpm",
    "packageManager",
    "devEngines",
    "engines",
    "executionEnv",
    "configDependencies"
  ].some((key) => manifest[key] !== void 0) || ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].some(
    (key) => manifest[key] && Object.keys(manifest[key]).length
  ))
    throw Error("HARNESS_STORE_RECOVERY_PROFILE_NOT_EMPTY");
  return { bytes: bytes2, bundles };
}
function assertHarnessRecoveryInput(profile, env) {
  const user = env.HOME || env.USERPROFILE || homedir3();
  for (const [key, value] of Object.entries(env)) {
    if (!value) continue;
    const match = key.match(/^(?:npm|pnpm)_config_(.+)$/i);
    if (match && !storageKeys.has(match[1].replace(/[-_]/g, "").toLowerCase()) || /^(?:INIT_CWD|NODE_OPTIONS)$/i.test(key))
      throw Error("HARNESS_STORE_RECOVERY_PATH_OVERRIDE");
  }
  assertProfileConfiguration(profile, user);
  const config = env.XDG_CONFIG_HOME ? join5(env.XDG_CONFIG_HOME, "pnpm") : process.platform === "darwin" ? join5(user, "Library/Preferences/pnpm") : env.LOCALAPPDATA ? join5(env.LOCALAPPDATA, "pnpm/config") : join5(user, ".config/pnpm");
  const globalFiles = /* @__PURE__ */ new Set([
    join5(user, ".npmrc"),
    join5(config, "rc"),
    join5(config, "config.yaml"),
    ...env.PNPM_HOME ? [join5(env.PNPM_HOME, "rc")] : [],
    ...process.platform === "darwin" ? ["/etc/npmrc", "/usr/local/etc/npmrc"] : []
  ]);
  for (const path of globalFiles) {
    if (!present(path)) continue;
    for (const line of regularFile(path).toString("utf8").split(/\r?\n/)) {
      if (!line.trim() || /^\s*[#;]/.test(line)) continue;
      const assignment = line.match(/^([\w-]+)\s*[:=]\s*([^\r\n]+)$/);
      const key = assignment?.[1];
      const rc = /(?:^|[\\/])(?:rc|\.npmrc)$/.test(path);
      if (rc && key === "strict-ssl" && !/^(['"]?)true\1$/i.test(assignment[2].trim()))
        throw Error("HARNESS_STORE_RECOVERY_TLS_REQUIRED");
      const inertRc = rc && (key === "puppeteer_download_host" || key === "strict-ssl");
      const authKey = rc && /^(?:(?:\/\/[^\s=]+\/):)?(?:_authToken|_auth|username|_password|always-auth)\s*=/.test(
        line
      );
      if (!authKey && !inertRc && (!key || !storageKeys.has(key.replace(/[-_]/g, "").toLowerCase())))
        throw Error("HARNESS_STORE_RECOVERY_GLOBAL_CONFIG_PRESENT");
    }
  }
  manifestBeforeRecovery(profile);
}
var scopedSettings = {
  modulesDir: "node_modules",
  virtualStoreDir: "node_modules/.pnpm",
  lockfileDir: void 0,
  workspaceDir: void 0,
  globalPnpmfile: void 0,
  lockfile: "true"
};
async function verifyHarnessRecoveryScope(profile, env, nativeConfig) {
  assertHarnessRecoveryInput(profile, env);
  const tls = await nativeConfig("strict-ssl");
  assertHarnessRecoveryInput(profile, env);
  if (tls !== "true") throw Error("HARNESS_STORE_RECOVERY_TLS_REQUIRED");
  const settings = {
    ...scopedSettings,
    ...workspaceBytes(profile) ? { lockfileDir: profile, workspaceDir: profile } : {}
  };
  for (const [key, allowed] of Object.entries(settings)) {
    assertHarnessRecoveryInput(profile, env);
    const actual = await nativeConfig(key);
    if (!actual || actual === "undefined" || actual === allowed || allowed && key !== "lockfile" && actual === join5(profile, allowed))
      continue;
    throw Error(`HARNESS_STORE_RECOVERY_PATH_OVERRIDE: ${key}`);
  }
}
function regularFile(path) {
  if (!lstatSync3(path).isFile()) throw Error("HARNESS_STORE_RECOVERY_BASELINE_UNSUPPORTED");
  return readFileSync3(path);
}
function recordedStore(modules) {
  if (!lstatSync3(modules).isDirectory())
    throw Error("HARNESS_STORE_RECOVERY_BASELINE_UNSUPPORTED");
  const raw = regularFile(join5(modules, ".modules.yaml")).toString("utf8");
  if (raw.trimStart().startsWith("{")) {
    const { storeDir } = JSON.parse(raw);
    if (typeof storeDir !== "string" || !storeDir)
      throw Error("HARNESS_STORE_RECOVERY_BASELINE_UNSUPPORTED");
    return storeDir;
  }
  const rows = [...raw.matchAll(/^storeDir: ([^\r\n]+)\r?$/gm)];
  if (rows.length !== 1) throw Error("HARNESS_STORE_RECOVERY_BASELINE_UNSUPPORTED");
  const value = rows[0][1].trim();
  if (value.startsWith('"')) return JSON.parse(value);
  if (value.startsWith("'") && value.endsWith("'"))
    return value.slice(1, -1).replaceAll("''", "'");
  return value;
}
async function withHarnessStoreRecovery({ profile, manager, currentStore, env = process.env, nativeBundlesBefore, verifyNativeBundles }, install) {
  const modules = join5(profile, "node_modules");
  const store = recordedStore(modules);
  if (store === currentStore) return install();
  if (store !== `${profile}/D:\\.pnpm-store/v11` || !isAbsolute2(currentStore) || currentStore.startsWith(`${profile}/`) || !lstatSync3(currentStore).isDirectory())
    throw Error("HARNESS_STORE_RECOVERY_BASELINE_UNSUPPORTED");
  assertHarnessRecoveryInput(profile, env);
  const manifestPath = join5(profile, "package.json");
  const { bytes: manifestBytes, bundles } = manifestBeforeRecovery(profile);
  const workspacePath = join5(profile, "pnpm-workspace.yaml");
  const workspaceBefore = workspaceBytes(profile);
  const workspaceUnchanged = () => sameBytes(workspacePath, workspaceBefore);
  const lockPath = join5(profile, "pnpm-lock.yaml");
  const lockBytes = existsSync(lockPath) ? regularFile(lockPath) : null;
  const id3 = randomUUID3();
  const backup = join5(profile, `node_modules.asam-store-before-${id3}`);
  const journal = join5(manager, "store-recovery.json");
  if (existsSync(journal)) throw Error(`HARNESS_STORE_RECOVERY_MANUAL_REVIEW: ${journal}`);
  const snapshot = (name2, bytes2) => {
    if (!bytes2) return null;
    const path = join5(manager, `store-before-${id3}-${name2}`);
    writeFileSync2(path, bytes2, { flag: "wx", mode: 384 });
    return { path, sha256: createHash3("sha256").update(bytes2).digest("hex") };
  };
  const manifestBefore = snapshot("package.json", manifestBytes);
  const lockBefore = snapshot("pnpm-lock.yaml", lockBytes);
  const workspaceSnapshot = snapshot("pnpm-workspace.yaml", workspaceBefore);
  writeFileSync2(
    journal,
    JSON.stringify(
      {
        schemaVersion: 1,
        profile,
        modules,
        backup,
        store,
        currentStore,
        manifestBefore,
        lockBefore,
        workspaceBefore: workspaceSnapshot,
        nativeBundlesBefore
      },
      null,
      2
    ) + "\n",
    { flag: "wx", mode: 384 }
  );
  renameSync(modules, backup);
  let result;
  try {
    const verifyBaseline = () => {
      if (!workspaceUnchanged())
        throw Error("HARNESS_STORE_RECOVERY_NATIVE_BASELINE_CHANGED");
    };
    result = await install(
      () => {
        if (recordedStore(modules) !== currentStore)
          throw Error("HARNESS_STORE_RECOVERY_TARGET_UNPROVEN");
        const afterBundles = JSON.parse(regularFile(manifestPath)).dsh?.profile?.bundles;
        if (!workspaceUnchanged() || !Array.isArray(afterBundles) || JSON.stringify(afterBundles.filter((name2) => name2 !== bundleOwner)) !== JSON.stringify(bundles))
          throw Error("HARNESS_STORE_RECOVERY_NATIVE_BASELINE_CHANGED");
        return verifyNativeBundles ? Promise.resolve(verifyNativeBundles()).then(verifyBaseline) : verifyBaseline();
      },
      () => {
        verifyBaseline();
        if (!sameBytes(manifestPath, manifestBytes) || !sameBytes(lockPath, lockBytes))
          throw Error("HARNESS_STORE_RECOVERY_NATIVE_BASELINE_CHANGED");
        assertHarnessRecoveryInput(profile, env);
      }
    );
  } catch (error) {
    if (!sameBytes(manifestPath, manifestBytes) || !sameBytes(lockPath, lockBytes) || !workspaceUnchanged())
      throw Error(`HARNESS_STORE_RECOVERY_MANUAL_REVIEW: ${journal}
${error.message}`, {
        cause: error
      });
    if (existsSync(modules)) renameSync(modules, `${backup}.failed`);
    renameSync(backup, modules);
    unlinkSync2(journal);
    throw error;
  }
  unlinkSync2(journal);
  return {
    ...result,
    storeRecovery: {
      backup,
      store: currentStore,
      workspaceBefore: workspaceSnapshot,
      nativeBundlesBefore
    }
  };
}

// tools/v2/hosts/harness-install.mjs
var packageName = "@asam-ui/dsh-development";
var hash = (bytes2) => createHash4("sha256").update(bytes2).digest("hex");
var json = (path) => JSON.parse(readFileSync4(path, "utf8"));
var write = (path, value) => writeFileSync3(path, JSON.stringify(value, null, 2) + "\n", { mode: 384 });
function noLinks(path) {
  const paths2 = [];
  for (let current = resolve(path); ; current = dirname4(current)) {
    paths2.unshift(current);
    if (dirname4(current) === current) break;
  }
  for (const current of paths2)
    if (lstatSync4(current, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error("HARNESS_STATE_LINK_UNSUPPORTED");
}
function verifyHarnessPackage(root, { allowAppleDouble = false, archiveRoot } = {}) {
  const ownership = json(join6(root, "asam-ownership.json"));
  if (ownership.schemaVersion !== 1 || ownership.owner !== packageName || !Array.isArray(ownership.files))
    throw Error("HARNESS_UNKNOWN_PACKAGE");
  const authored = /* @__PURE__ */ new Set(["asam-ownership.json", ...ownership.files.map((file2) => file2.path)]);
  for (const path of [...authored]) {
    const parts = path.split("/");
    while (parts.length > 1) {
      parts.pop();
      authored.add(parts.join("/"));
    }
  }
  const macMetadata = [];
  const walk = (prefix = "") => readdirSync2(join6(root, prefix), { withFileTypes: true }).flatMap((entry) => {
    if (!prefix && ["node_modules", "asam-ownership.json"].includes(entry.name))
      return [];
    if (entry.isSymbolicLink()) throw Error("HARNESS_AUTHORED_LINK_UNSUPPORTED");
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    const sibling = prefix ? `${prefix}/${entry.name.slice(2)}` : entry.name.slice(2);
    const wrapper = !prefix && archiveRoot === "package" && entry.name === "._package";
    if (allowAppleDouble && entry.isFile() && entry.name.startsWith("._") && (wrapper || authored.has(sibling) && existsSync2(join6(root, sibling)))) {
      const metadata2 = join6(root, path);
      if (lstatSync4(metadata2).size <= 16 * 1024 * 1024 && isAppleDouble(readFileSync4(metadata2))) {
        macMetadata.push(path);
        return [];
      }
    }
    return entry.isDirectory() ? walk(path) : [{ path, sha256: hash(readFileSync4(join6(root, path))) }];
  }).sort((a, b) => a.path.localeCompare(b.path));
  const actual = walk();
  if (JSON.stringify(actual) !== JSON.stringify(ownership.files))
    throw Error("HARNESS_MODIFIED_CONTENT_PRESERVED");
  const metadata = json(join6(root, "package.json"));
  if (metadata.name !== packageName || !knownHarnessVersions.includes(metadata.engines?.dsh))
    throw Error("HARNESS_PACKAGE_IDENTITY_MISMATCH");
  return { ownership, metadata, files: actual, macMetadata };
}
async function run(command, args, { env = process.env, cwd, signal, onProgress, onProcess, timeoutMs = 3e5 } = {}) {
  signal?.throwIfAborted();
  let executable = command, argv = args;
  if (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(command)) {
    const values = [command, ...args];
    if (values.some((value) => /["%&|<>^!\r\n]/.test(value)))
      throw Error("HARNESS_LAUNCHER_PATH_UNSUPPORTED");
    executable = process.env.ComSpec || "cmd.exe";
    argv = ["/d", "/s", "/c", `"${values.map((value) => `"${value}"`).join(" ")}"`];
  }
  const finishLog = nativeLog(command, args);
  return new Promise((resolveResult, reject) => {
    const child = spawn(executable, argv, {
      env,
      cwd,
      windowsHide: true,
      windowsVerbatimArguments: process.platform === "win32" && /\.(?:cmd|bat)$/i.test(command),
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"]
    });
    if (child.pid) onProcess?.({ pid: child.pid, command, args });
    let stdout = "", stderr = "", failure2, hardKill;
    const stop = (reason) => {
      if (failure2) return;
      failure2 = reason;
      if (process.platform === "win32") {
        if (child.pid)
          spawnSync4("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
            windowsHide: true,
            timeout: 1e4
          });
      } else if (child.pid) {
        try {
          process.kill(-child.pid, "SIGTERM");
        } catch (error) {
          if (error.code !== "ESRCH") throw error;
        }
        hardKill = setTimeout(() => {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
          }
        }, 3e3);
      }
    };
    const timeout = setTimeout(() => stop(Error("HARNESS_NATIVE_TIMEOUT")), timeoutMs);
    const abort = () => stop(signal.reason ?? Error("HARNESS_CANCELLED"));
    signal?.addEventListener("abort", abort, { once: true });
    const cleanup = () => {
      clearTimeout(timeout);
      clearTimeout(hardKill);
      signal?.removeEventListener("abort", abort);
    };
    child.on("error", (error) => {
      cleanup();
      failure2 = error;
      finishLog({ stdout, stderr, error });
      reject(error);
    });
    child.stdout.on("data", (bytes2) => {
      stdout += bytes2;
      onProgress?.(bytes2.toString());
      if (stdout.length + stderr.length > 4 * 1024 * 1024)
        stop(Error("HARNESS_NATIVE_OUTPUT_LIMIT"));
    });
    child.stderr.on("data", (bytes2) => {
      stderr += bytes2;
      onProgress?.(bytes2.toString());
      if (stdout.length + stderr.length > 4 * 1024 * 1024)
        stop(Error("HARNESS_NATIVE_OUTPUT_LIMIT"));
    });
    child.on("close", (code, signal2) => {
      cleanup();
      finishLog({ status: code, signal: signal2, stdout, stderr, error: failure2 });
      if (failure2 || code !== 0)
        reject(
          Error(`HARNESS_NATIVE_FAILED: ${failure2?.message || code}
${stderr || stdout}`)
        );
      else resolveResult(stdout);
    });
  });
}
function assertHarnessDesktopInitialized(home) {
  const manifest = join6(home, "profiles", "desktop", "package.json");
  noLinks(manifest);
  if (!existsSync2(manifest) || !lstatSync4(manifest).isFile())
    throw Error("HARNESS_DESKTOP_INITIALIZATION_REQUIRED");
}
async function requireDesktopClosed(launcher, signal) {
  const command = realpathSync(launcher.command);
  let executable;
  if (process.platform === "win32") {
    const suffix = /[\\/]resources[\\/]runtime[\\/]cli[\\/]bin[\\/]dsh\.cmd$/i;
    if (suffix.test(command))
      executable = join6(command.replace(suffix, ""), "DeepSeek Harness.exe");
  } else if (process.platform === "darwin") {
    const suffix = /\/Resources\/runtime\/cli\/bin\/dsh$/;
    if (suffix.test(command))
      executable = join6(command.replace(suffix, ""), "MacOS/DeepSeek Harness");
  }
  if (!executable || !existsSync2(executable)) throw Error("HARNESS_DESKTOP_LAUNCHER_REQUIRED");
  executable = realpathSync(executable);
  const observe = (binary, args, env) => run(binary, args, { signal, env, timeoutMs: 6e4 });
  let running = [];
  try {
    if (process.platform === "win32") {
      const result = await observe(
        join6(
          process.env.SystemRoot || "C:/Windows",
          "System32/WindowsPowerShell/v1.0/powershell.exe"
        ),
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `Get-CimInstance Win32_Process -Filter "Name = 'DeepSeek Harness.exe'" -ErrorAction Stop | Where-Object { $_.ExecutablePath -eq $env:ASAM_DESKTOP_EXECUTABLE -and $_.CommandLine -notmatch '(?:^|\\s)--(?:type(?:=|\\s)|expose-internals(?:\\s|$))' } | Select-Object -ExpandProperty ProcessId | ConvertTo-Json -Compress`
        ],
        { ...process.env, ASAM_DESKTOP_EXECUTABLE: executable }
      );
      if (result.trim()) {
        const pids = JSON.parse(result);
        running = Array.isArray(pids) ? pids : [pids];
      }
    } else {
      const processes = await observe("/bin/ps", ["-Aww", "-o", "pid=,comm="]);
      const pids = processes.split("\n").flatMap((line) => {
        const match = line.match(/^\s*(\d+)\s+(.+?)\s*$/);
        return match && match[2] === executable ? [match[1]] : [];
      });
      if (pids.length) {
        const commands = await observe("/bin/ps", [
          "-ww",
          "-p",
          pids.join(","),
          "-o",
          "pid=,args="
        ]);
        running = commands.split("\n").filter(
          (line) => line.trim() && !/(?:^|\s)--(?:type(?:=|\s)|expose-internals(?:\s|$))/.test(line)
        );
      }
    }
  } catch (error) {
    signal?.throwIfAborted();
    throw Error("HARNESS_DESKTOP_STATUS_UNAVAILABLE", { cause: error });
  }
  if (running.length) throw Error("HARNESS_DESKTOP_CLOSE_REQUIRED");
}
function atomic(path, bytes2, expected) {
  const current = existsSync2(path) ? readFileSync4(path) : null;
  if (expected === null ? current !== null : !current?.equals(expected))
    throw Error("HARNESS_STATE_CHANGED");
  const temporary = `${path}.incoming-${randomUUID4()}`;
  writeFileSync3(temporary, bytes2, { flag: "wx", mode: 384 });
  renameSync2(temporary, path);
}
function committedStateBytes(home, profile, incoming, previous) {
  return Buffer.from(
    JSON.stringify(
      { owner: packageName, home: resolve(home), profile, current: incoming, previous },
      null,
      2
    ) + "\n"
  );
}
function journalWasCommitted(manager, pending, state, bytes2, home, profile) {
  if (state?.owner !== packageName || state.home !== resolve(home) || state.profile !== profile || JSON.stringify(state.current) !== JSON.stringify(pending.incoming))
    return false;
  if (pending.afterStateSHA256 !== void 0) return pending.afterStateSHA256 === hash(bytes2);
  if (pending.beforeStateSHA256 === null)
    return bytes2.equals(committedStateBytes(home, profile, pending.incoming, null));
  for (const name2 of readdirSync2(manager)) {
    if (!/^state-before-[0-9a-f-]+\.json$/.test(name2)) continue;
    const path = join6(manager, name2);
    noLinks(path);
    const previousBytes = readFileSync4(path);
    if (hash(previousBytes) !== pending.beforeStateSHA256) continue;
    const previous = JSON.parse(previousBytes);
    return previous.owner === packageName && previous.home === resolve(home) && previous.profile === profile && bytes2.equals(
      committedStateBytes(home, profile, pending.incoming, previous.current ?? null)
    );
  }
  return false;
}
async function inspectHarnessNativeBundles({
  app,
  executable,
  cwd = app,
  env = process.env,
  signal
}) {
  return JSON.parse(
    await run(
      executable,
      [
        "--expose-internals",
        "--input-type=module",
        "--eval",
        `import fs from 'node:fs'; import path from 'node:path'; import {createRequire} from 'node:module'; import {createHash} from 'node:crypto';
const root=process.argv[1], request=createRequire(path.join(root,'package.json'));
const values=['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app'].map(name=>{
const expected=fs.realpathSync(path.join(root,'node_modules',name));
const actual=(request.resolve.paths(name)||[]).map(base=>path.join(base,name)).find(dir=>fs.existsSync(path.join(dir,'package.json')));
if(!actual||fs.realpathSync(actual)!==expected)throw Error('HARNESS_NATIVE_BUNDLE_ORIGIN_UNPROVEN');
const bytes=fs.readFileSync(path.join(expected,'package.json')), pkg=JSON.parse(bytes), entry=fs.realpathSync(request.resolve(name));
if(pkg.name!==name||typeof pkg.version!=='string'||!entry.startsWith(expected+path.sep))throw Error('HARNESS_NATIVE_BUNDLE_ORIGIN_UNPROVEN');
return {name,version:pkg.version,directory:expected,entry,manifestSHA256:createHash('sha256').update(bytes).digest('hex')};});
console.log(JSON.stringify(values));`,
        join6(app, "Resources/app.asar/dsh")
      ],
      {
        cwd,
        env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
        signal,
        timeoutMs: 15e3
      }
    )
  );
}
function registeredDesktopState(defaultRoot, home, profileRoot, target) {
  try {
    const defaultManager = join6(defaultRoot, "desktop");
    noLinks(defaultManager);
    if (["state.json", "pending.json", "installer.lock", "store-recovery.json"].some(
      (name2) => lstatSync4(join6(defaultManager, name2), { throwIfNoEntry: false })
    ))
      return;
    const manifest = join6(profileRoot, "package.json");
    noLinks(manifest);
    noLinks(target);
    const registration = json(manifest);
    const dependency = registration.dependencies?.[packageName];
    const bundles = registration.dsh?.profile?.bundles;
    if (!Array.isArray(bundles) || !bundles.includes(packageName) || typeof dependency !== "string" || !/^file:[a-z]:[\\/]/i.test(dependency))
      return;
    const archive = resolve(dependency.slice(5));
    const slot = dirname4(archive);
    const manager = dirname4(slot);
    if (basename4(archive) !== "plugin.tgz" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(basename4(slot)) || basename4(manager) !== "desktop")
      return;
    const statePath = join6(manager, "state.json");
    const runtimePath = join6(target, "harness-runtime.json");
    const ownershipPath = join6(target, "asam-ownership.json");
    noLinks(archive);
    noLinks(statePath);
    const archiveInfo = lstatSync4(archive, { throwIfNoEntry: false });
    if (!archiveInfo?.isFile() || archiveInfo.size > 512 * 1024 * 1024) return;
    for (const path of [statePath, runtimePath, ownershipPath])
      if (!lstatSync4(path, { throwIfNoEntry: false })?.isFile()) return;
    if (lstatSync4(join6(manager, "pending.json"), { throwIfNoEntry: false })) return;
    const state = json(statePath);
    const current = state.current;
    const runtime = json(runtimePath);
    if (state.owner !== packageName || state.home !== resolve(home) || state.profile !== "desktop" || !current || !isAbsolute3(current.archive ?? "") || relative(current.archive, archive) !== "" || !isAbsolute3(runtime.toolsConfigRoot ?? "") || relative(runtime.toolsConfigRoot, join6(manager, "tool-settings")) !== "" || !isDeepStrictEqual(current.toolSettings, runtime) || hash(readFileSync4(ownershipPath)) !== current.ownershipSHA256 || hash(readFileSync4(archive)) !== current.archiveSHA256)
      return;
    return { root: dirname4(manager), archive, ownershipSHA256: current.ownershipSHA256 };
  } catch {
    return void 0;
  }
}
function normalizeHarnessProfile(profile) {
  return process.platform === "win32" && typeof profile === "string" && profile.toLowerCase() === "desktop" ? "desktop" : profile;
}
async function runHarnessInstall(options2) {
  const { launcher, home, node22, stateRoot, action = "install" } = options2;
  const profile = normalizeHarnessProfile(options2.profile);
  if (!["install", "update", "uninstall", "check"].includes(action))
    throw Error("INSTALL_ACTION_UNSUPPORTED");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(profile ?? ""))
    throw Error("HARNESS_PROFILE_REQUIRED");
  for (const path of [launcher?.command, home, node22, stateRoot])
    if (typeof path !== "string" || !isAbsolute3(path))
      throw Error("HARNESS_ABSOLUTE_PATH_REQUIRED");
  noLinks(home);
  noLinks(stateRoot);
  if (!Array.isArray(launcher.args) || launcher.args.some((value) => typeof value !== "string"))
    throw Error("HARNESS_LAUNCHER_REQUIRED");
  const profileRoot = join6(home, "profiles", profile);
  if (process.platform !== "win32" || profile !== "desktop")
    return runHarnessProfileInstall(options2, profileRoot);
  assertHarnessDesktopInitialized(home);
  const profileLockPath = join6(profileRoot, ".asam-ui-installer.lock");
  let profileLock;
  try {
    profileLock = openSync2(profileLockPath, "wx");
  } catch (error) {
    if (error.code === "EEXIST") throw Error("HARNESS_DESKTOP_INSTALLER_BUSY");
    throw error;
  }
  try {
    return await runHarnessProfileInstall({ ...options2, profile }, profileRoot);
  } finally {
    try {
      closeSync2(profileLock);
    } finally {
      unlinkSync3(profileLockPath);
    }
  }
}
async function runHarnessProfileInstall({
  launcher,
  home,
  profile,
  source,
  archive,
  node22,
  stateRoot,
  findPreviousState = false,
  action = "install",
  recoverStore = false,
  signal,
  onStage,
  onProgress,
  onProcess
}, profileRoot) {
  const childEnv = { ...harnessEnvironment(), DSH_HOME: home };
  if (recoverStore) {
    noLinks(join6(home, "profiles", profile));
    assertHarnessRecoveryInput(join6(home, "profiles", profile), childEnv);
  }
  const native3 = async (args, beforeRun) => {
    const operation = args[0] === "--version" ? "version" : args[3];
    const message = {
      version: "\u6B63\u5728\u68C0\u67E5 DeepSeek Harness \u7248\u672C\u2026",
      list: "\u6B63\u5728\u8BFB\u53D6 DeepSeek Harness \u63D2\u4EF6\u767B\u8BB0\u2026",
      add: "\u6B63\u5728\u8C03\u7528 DeepSeek Harness \u5B89\u88C5\u4E13\u5BB6\u2026",
      remove: "\u6B63\u5728\u8C03\u7528 DeepSeek Harness \u5378\u8F7D\u4E13\u5BB6\u2026"
    }[operation];
    if (message) onStage?.({ phase: `harness-${operation}`, message });
    if (profile === "desktop" && (args.includes("add") || args.includes("remove")))
      await requireDesktopClosed(launcher, signal);
    if (recoverStore) assertHarnessRecoveryInput(profileRoot, childEnv);
    beforeRun?.();
    return run(launcher.command, [...launcher.args, ...args], {
      env: childEnv,
      signal,
      onProcess,
      onProgress: args.includes("add") || args.includes("remove") ? onProgress : void 0
    });
  };
  const hostVersion = (await native3(["--version"])).trim();
  if (!supportedHarnessVersions.includes(hostVersion)) throw Error("HARNESS_VERSION_UNSUPPORTED");
  const nodeVersion = (await run(node22, ["--version"], { signal })).trim();
  const [major, minor] = nodeVersion.slice(1).split(".").map(Number);
  if (major !== 22 || minor < 19) throw Error("ASAM_NODE22_REQUIRED");
  if (recoverStore && (process.platform !== "darwin" || profile !== "desktop" || action !== "install"))
    throw Error("HARNESS_STORE_RECOVERY_REQUIRES_MAC_DESKTOP_INSTALL");
  if (profile === "desktop") assertHarnessDesktopInitialized(home);
  if (profile === "desktop" && action !== "check") await requireDesktopClosed(launcher, signal);
  if (existsSync2(join6(profileRoot, "package.json"))) {
    await native3(["plugin", "--profile", profile, "list", "--depth", "0"]);
    const userPatch = join6(profileRoot, "cordis.patch.yml");
    if (existsSync2(userPatch) && /asam-ui-development/.test(readFileSync4(userPatch, "utf8")))
      throw Error("HARNESS_USER_OVERRIDE_CONFLICT_PRESERVED");
  }
  onStage?.({
    phase: "harness-ownership",
    message: "\u6B63\u5728\u6838\u5BF9 DeepSeek Harness \u4E13\u5BB6\u7684\u539F\u5B89\u88C5\u8BB0\u5F55\u2026"
  });
  const target = join6(profileRoot, "node_modules/@asam-ui/dsh-development");
  const previousState = findPreviousState && process.platform === "win32" && profile === "desktop" && action === "uninstall" ? registeredDesktopState(stateRoot, home, profileRoot, target) : void 0;
  const effectiveStateRoot = previousState?.root ?? stateRoot;
  const manager = join6(effectiveStateRoot, profile);
  const recheckPreviousState = () => {
    if (previousState && !isDeepStrictEqual(
      registeredDesktopState(stateRoot, home, profileRoot, target),
      previousState
    ))
      throw Error("HARNESS_UNMANAGED_INSTALLATION_PRESERVED");
  };
  const toolSettings = {
    schemaVersion: 1,
    toolsConfigRoot: join6(manager, "tool-settings"),
    cacheRoot: process.env.ASAM_OCR_CACHE_ROOT || join6(effectiveStateRoot, "ocr"),
    ...process.env.ASAM_OCR_BINARY ? { binary: process.env.ASAM_OCR_BINARY } : {}
  };
  if (existsSync2(manager) && lstatSync4(manager).isSymbolicLink())
    throw Error("HARNESS_STATE_LINK_UNSUPPORTED");
  mkdirSync2(manager, { recursive: true });
  const lockPath = join6(manager, "installer.lock");
  const lock = openSync2(lockPath, "wx");
  try {
    recheckPreviousState();
    const storeRecoveryJournal = join6(manager, "store-recovery.json");
    if (existsSync2(storeRecoveryJournal))
      throw Error(`HARNESS_STORE_RECOVERY_MANUAL_REVIEW: ${storeRecoveryJournal}`);
    const statePath = join6(manager, "state.json");
    const pendingPath = join6(manager, "pending.json");
    noLinks(statePath);
    noLinks(pendingPath);
    const before = existsSync2(statePath) ? readFileSync4(statePath) : null;
    const state = before ? JSON.parse(before) : null;
    let pendingBytes = existsSync2(pendingPath) ? readFileSync4(pendingPath) : null;
    let pending = pendingBytes ? JSON.parse(pendingBytes) : null;
    if (recoverStore && (pending || state?.current))
      throw Error("HARNESS_STORE_RECOVERY_REQUIRES_CLEAN_TRANSACTION");
    let committedPending = false;
    if (pending) {
      const rel = relative(manager, pending.incoming?.archive ?? manager);
      if (pending.owner !== packageName || pending.home !== resolve(home) || pending.profile !== profile || !rel || isAbsolute3(rel) || rel === ".." || rel.startsWith(`..${sep}`))
        throw Error("HARNESS_PENDING_CONFLICT_PRESERVED");
      noLinks(pending.incoming.archive);
      if (hash(readFileSync4(pending.incoming.archive)) !== pending.incoming.archiveSHA256)
        throw Error("HARNESS_PENDING_ARCHIVE_CHANGED");
      if (pending.beforeStateSHA256 !== (before ? hash(before) : null)) {
        committedPending = Boolean(
          before && journalWasCommitted(manager, pending, state, before, home, profile)
        );
        if (!committedPending) throw Error("HARNESS_PENDING_CONFLICT_PRESERVED");
      } else if (pending.afterStateSHA256 !== void 0 && pending.afterStateSHA256 !== hash(
        committedStateBytes(home, profile, pending.incoming, state?.current ?? null)
      ))
        throw Error("HARNESS_PENDING_CONFLICT_PRESERVED");
      if (!committedPending && !["install", "update", "check", "uninstall"].includes(action))
        throw Error("HARNESS_RESUME_INSTALL_REQUIRED");
    }
    if (state && (state.owner !== packageName || state.home !== resolve(home) || state.profile !== profile))
      throw Error("HARNESS_STATE_CONFLICT_PRESERVED");
    let installed;
    if (existsSync2(target)) {
      installed = verifyHarnessPackage(realpathSync(target), {
        allowAppleDouble: true,
        archiveRoot: "package"
      });
      const owned = [state?.current, pending?.incoming].filter(Boolean).some(
        (record2) => installed.metadata.version === record2.version && hash(readFileSync4(join6(target, "asam-ownership.json"))) === record2.ownershipSHA256
      );
      if (!owned) throw Error("HARNESS_UNMANAGED_INSTALLATION_PRESERVED");
    }
    if (committedPending) {
      const bundles = json(join6(profileRoot, "package.json")).dsh?.profile?.bundles;
      if (!installed || installed.metadata.version !== pending.incoming.version || hash(readFileSync4(join6(target, "asam-ownership.json"))) !== pending.incoming.ownershipSHA256 || !Array.isArray(bundles) || !bundles.includes(packageName))
        throw Error("HARNESS_PENDING_INSTALLATION_UNPROVEN_PRESERVED");
      if (!readFileSync4(statePath).equals(before)) throw Error("HARNESS_STATE_CHANGED");
      if (!readFileSync4(pendingPath).equals(pendingBytes))
        throw Error("HARNESS_JOURNAL_CHANGED_PRESERVED");
      unlinkSync3(pendingPath);
      pending = null;
      pendingBytes = null;
    }
    if (pending && action === "uninstall") {
      const tar2 = process.platform === "win32" && process.env.SystemRoot ? join6(process.env.SystemRoot, "System32/tar.exe") : "tar";
      const archived2 = JSON.parse(
        await run(tar2, ["-xOf", pending.incoming.archive, "package/package.json"], {
          signal
        })
      );
      const archivedOwnership = await run(
        tar2,
        ["-xOf", pending.incoming.archive, "package/asam-ownership.json"],
        { signal }
      );
      if (archived2.name !== packageName || archived2.version !== pending.incoming.version || hash(Buffer.from(archivedOwnership)) !== pending.incoming.ownershipSHA256)
        throw Error("HARNESS_PENDING_INSTALLATION_UNPROVEN_PRESERVED");
      const bundleList = () => {
        const value = existsSync2(join6(profileRoot, "package.json")) ? json(join6(profileRoot, "package.json")).dsh?.profile?.bundles : [];
        if (value !== void 0 && !Array.isArray(value))
          throw Error("HARNESS_PENDING_INSTALLATION_UNPROVEN_PRESERVED");
        return value || [];
      };
      const hadNative = Boolean(installed || bundleList().includes(packageName));
      if (hadNative) await native3(["plugin", "--profile", profile, "remove", packageName]);
      if (existsSync2(target) || bundleList().includes(packageName))
        throw Error("HARNESS_UNINSTALL_INCOMPLETE");
      const currentState = existsSync2(statePath) ? readFileSync4(statePath) : null;
      if (before === null ? currentState !== null : !currentState?.equals(before))
        throw Error("HARNESS_STATE_CHANGED");
      if (!readFileSync4(pendingPath).equals(pendingBytes))
        throw Error("HARNESS_JOURNAL_CHANGED_PRESERVED");
      const preservedJournal = join6(manager, `pending-before-uninstall-${randomUUID4()}.json`);
      renameSync2(pendingPath, preservedJournal);
      if (before && state.current)
        atomic(
          statePath,
          Buffer.from(
            JSON.stringify({ ...state, current: null, previous: state.current }) + "\n"
          ),
          before
        );
      return {
        status: hadNative ? "removed" : "absent",
        profile,
        preservedJournal,
        preservedArchive: pending.incoming.archive,
        recoveredPending: true
      };
    }
    if (action === "check") {
      const hostMismatch = installed && installed.metadata.engines.dsh !== hostVersion;
      const bundles = existsSync2(join6(profileRoot, "package.json")) ? json(join6(profileRoot, "package.json")).dsh?.profile?.bundles : [];
      return {
        ...pending ? {
          code: "HARNESS_RESUME_INSTALL_REQUIRED",
          recovery: "\u4F7F\u7528\u539F\u56FA\u5B9A\u8F93\u5165\u6062\u590D\uFF0C\u6216\u5378\u8F7D\u5DF2\u6838\u5F52\u5C5E\u7684\u672A\u5B8C\u6210\u5B89\u88C5\uFF1B\u539F\u4E8B\u52A1\u4FDD\u7559\u3002"
        } : hostMismatch ? {
          code: "HARNESS_PACKAGE_HOST_VERSION_MISMATCH",
          message: `\u73B0\u6709\u4E13\u5BB6\u5305\u9002\u914D ${installed.metadata.engines.dsh}\uFF0C\u5F53\u524D\u5BBF\u4E3B\u4E3A ${hostVersion}\u3002\u8BF7\u4F7F\u7528\u5339\u914D\u53D1\u884C\u5347\u7EA7\u4E13\u5BB6\u3002`
        } : {},
        status: pending || hostMismatch ? "partial" : !existsSync2(target) ? "absent" : Array.isArray(bundles) && bundles.includes(packageName) ? "registered" : "installed-not-enabled-or-unknown",
        profile,
        version: state?.current?.version,
        harnessVersion: hostVersion,
        packageHarnessVersion: installed?.metadata.engines.dsh,
        hostCompatibility: !installed ? "absent" : installed.metadata.engines.dsh === hostVersion ? "matched" : "mismatch",
        hostUsability: "\u8BF7\u5728 DeepSeek Harness \u4E2D\u65B0\u5EFA\u5BF9\u8BDD\uFF0C\u8BD5\u7528\u4E13\u5BB6\u6280\u80FD\u548C\u5DE5\u5177\u3002"
      };
    }
    if (action === "uninstall") {
      if (!existsSync2(target)) {
        const bundles = existsSync2(join6(profileRoot, "package.json")) ? json(join6(profileRoot, "package.json")).dsh?.profile?.bundles : [];
        if (Array.isArray(bundles) && bundles.includes(packageName))
          throw Error("HARNESS_UNINSTALL_INCOMPLETE");
        if (state?.current)
          atomic(
            statePath,
            Buffer.from(
              JSON.stringify({ ...state, current: null, previous: state.current }) + "\n"
            ),
            before
          );
        return { status: "absent", profile };
      }
      if (previousState) {
        const tar2 = join6(process.env.SystemRoot || "C:/Windows", "System32/tar.exe");
        const archivedOwnership = await run(
          tar2,
          ["-xOf", previousState.archive, "package/asam-ownership.json"],
          { signal }
        );
        if (hash(Buffer.from(archivedOwnership)) !== previousState.ownershipSHA256)
          throw Error("HARNESS_UNMANAGED_INSTALLATION_PRESERVED");
      }
      await native3(["plugin", "--profile", profile, "remove", packageName], () => {
        if (!previousState) return;
        recheckPreviousState();
        if (!readFileSync4(statePath).equals(before)) throw Error("HARNESS_STATE_CHANGED");
        verifyHarnessPackage(target, { allowAppleDouble: true, archiveRoot: "package" });
      });
      if (existsSync2(target)) throw Error("HARNESS_UNINSTALL_INCOMPLETE");
      atomic(
        statePath,
        Buffer.from(
          JSON.stringify({ ...state, current: null, previous: state.current }) + "\n"
        ),
        before
      );
      return { status: "removed", profile, preservedArchive: state.current.archive };
    }
    let incoming;
    if (pending) {
      if (!isAbsolute3(source ?? "") || !isAbsolute3(archive ?? "") || hash(readFileSync4(join6(source, "asam-ownership.json"))) !== pending.incoming.inputOwnershipSHA256 || hash(readFileSync4(archive)) !== pending.incoming.inputArchiveSHA256 || pending.incoming.node22 !== realpathSync(node22))
        throw Error("HARNESS_RESUME_INPUT_MISMATCH");
      verifyHarnessPackage(source);
      incoming = pending.incoming;
    } else {
      if (!isAbsolute3(source ?? "") || !isAbsolute3(archive ?? ""))
        throw Error("HARNESS_SOURCE_REQUIRED");
      noLinks(source);
      noLinks(archive);
      const accepted = verifyHarnessPackage(source);
      if (accepted.metadata.engines.dsh !== hostVersion)
        throw Error("HARNESS_PACKAGE_HOST_VERSION_MISMATCH");
      const { prepareTool: prepareTool2, nativeCandidates: nativeCandidates2 } = await import(pathToFileURL(join6(source, "tools/v2/hosts/ocr-tool.mjs")));
      const prepared = await prepareTool2({
        cacheRoot: toolSettings.cacheRoot,
        candidates: [
          ...toolSettings.binary ? [toolSettings.binary] : [],
          ...nativeCandidates2()
        ],
        downloadTimeoutMs: 6e5,
        allowDownload: process.env.ASAM_INSTALL_ALLOW_DOWNLOAD !== "0",
        preferMirror: true,
        signal,
        onProgress: onStage
      });
      if (prepared.status !== "pass")
        throw Error(`HARNESS_OCR_PREPARATION_${prepared.code || prepared.status}`);
      toolSettings.binary = prepared.binary;
      if (existsSync2(target) && installed.macMetadata.length === 0 && state?.current?.inputOwnershipSHA256 === hash(readFileSync4(join6(source, "asam-ownership.json"))) && state.current.node22 === realpathSync(node22) && JSON.stringify(state.current.toolSettings) === JSON.stringify(toolSettings))
        return { status: "unchanged", profile, version: accepted.metadata.version };
      onStage?.({
        phase: "harness-repack",
        message: "\u6B63\u5728\u6838\u5BF9\u5E76\u51C6\u5907 DeepSeek Harness \u672C\u673A\u5B89\u88C5\u5305\u2026"
      });
      const staging = mkdtempSync3(join6(tmpdir2(), "asam-harness-work-"));
      try {
        cpSync(source, join6(staging, "package"), { recursive: true });
        const local = join6(staging, "package");
        const patch = `- insert:
    - id: asam-ui-development
      name: '${packageName}'
      config:
        node: ${JSON.stringify(realpathSync(node22))}
`;
        writeFileSync3(join6(local, "cordis.patch.yml"), patch);
        write(join6(local, "harness-runtime.json"), toolSettings);
        const owner = json(join6(local, "asam-ownership.json"));
        owner.files.find((file2) => file2.path === "cordis.patch.yml").sha256 = hash(
          Buffer.from(patch)
        );
        owner.files.push({
          path: "harness-runtime.json",
          sha256: hash(readFileSync4(join6(local, "harness-runtime.json")))
        });
        owner.files.sort((a, b) => a.path.localeCompare(b.path));
        write(join6(local, "asam-ownership.json"), owner);
        verifyHarnessPackage(local);
        const localArchive = join6(staging, "plugin.tgz");
        const tar2 = process.platform === "win32" && process.env.SystemRoot ? join6(process.env.SystemRoot, "System32/tar.exe") : "tar";
        await run(tar2, ["-czf", localArchive, "-C", staging, "package"], {
          env: { ...process.env, COPYFILE_DISABLE: "1" },
          signal
        });
        const installedReceipt = join6(manager, randomUUID4());
        mkdirSync2(installedReceipt);
        const installedArchive = join6(installedReceipt, "plugin.tgz");
        copyFileSync2(localArchive, installedArchive);
        if (hash(readFileSync4(installedArchive)) !== hash(readFileSync4(localArchive)))
          throw Error("HARNESS_ARCHIVE_COPY_MISMATCH");
        incoming = {
          toolSettings,
          version: accepted.metadata.version,
          node22: realpathSync(node22),
          archive: installedArchive,
          archiveSHA256: hash(readFileSync4(localArchive)),
          inputArchiveSHA256: hash(readFileSync4(archive)),
          inputOwnershipSHA256: hash(readFileSync4(join6(source, "asam-ownership.json"))),
          ownershipSHA256: hash(readFileSync4(join6(local, "asam-ownership.json")))
        };
      } finally {
        try {
          rmSync2(staging, { recursive: true, force: true });
        } catch (error) {
          nativeLog("installer-work-cleanup", [staging])({ error });
        }
      }
    }
    const tar = process.platform === "win32" && process.env.SystemRoot ? join6(process.env.SystemRoot, "System32/tar.exe") : "tar";
    onStage?.({
      phase: "harness-archive",
      message: "\u6B63\u5728\u68C0\u67E5 DeepSeek Harness \u5B89\u88C5\u5305\u7248\u672C\u548C\u5F52\u5C5E\u2026"
    });
    const archived = JSON.parse(
      await run(tar, ["-xOf", incoming.archive, "package/package.json"], { signal })
    );
    if (archived.name !== packageName || archived.version !== incoming.version)
      throw Error("HARNESS_ARCHIVE_IDENTITY_MISMATCH");
    if (archived.engines?.dsh !== hostVersion)
      throw Error("HARNESS_PACKAGE_HOST_VERSION_MISMATCH");
    const committedBytes = committedStateBytes(home, profile, incoming, state?.current ?? null);
    const journalBytes = pendingBytes ?? Buffer.from(
      JSON.stringify(
        {
          owner: packageName,
          home: resolve(home),
          profile,
          beforeStateSHA256: before ? hash(before) : null,
          afterStateSHA256: hash(committedBytes),
          incoming
        },
        null,
        2
      ) + "\n"
    );
    const install = async (verifyStore = () => {
    }, verifyBeforeNative = () => {
    }) => {
      if (!pendingBytes)
        writeFileSync3(pendingPath, journalBytes, { flag: "wx", mode: 384 });
      if (before)
        writeFileSync3(join6(manager, `state-before-${randomUUID4()}.json`), before, {
          flag: "wx",
          mode: 384
        });
      try {
        await native3(
          [
            "plugin",
            "--profile",
            profile,
            "add",
            incoming.archive,
            "--ignore-scripts",
            ...recoverStore ? harnessRecoveryProbeArgs : []
          ],
          verifyBeforeNative
        );
        onStage?.({
          phase: "harness-installed",
          message: "\u6B63\u5728\u6838\u5BF9\u5DF2\u5B89\u88C5\u7684 DeepSeek Harness \u4E13\u5BB6\u6587\u4EF6\u2026"
        });
        installed = verifyHarnessPackage(realpathSync(target), {
          allowAppleDouble: true,
          archiveRoot: "package"
        });
        if (hash(readFileSync4(join6(target, "asam-ownership.json"))) !== incoming.ownershipSHA256)
          throw Error("HARNESS_INSTALLED_HASH_MISMATCH");
        await verifyStore();
      } catch (error) {
        if (!signal?.aborted && state?.current && installed?.metadata.engines.dsh === hostVersion && hash(readFileSync4(state.current.archive)) === state.current.archiveSHA256)
          await native3([
            "plugin",
            "--profile",
            profile,
            "add",
            state.current.archive,
            "--ignore-scripts"
          ]);
        throw error;
      }
      atomic(statePath, committedBytes, before);
      if (!readFileSync4(pendingPath).equals(journalBytes))
        throw Error("HARNESS_JOURNAL_CHANGED_PRESERVED");
      unlinkSync3(pendingPath);
      return {
        status: "registered",
        profile,
        version: incoming.version,
        hostUsability: "pending-real-host-check"
      };
    };
    if (!recoverStore || !existsSync2(join6(profileRoot, "node_modules"))) return await install();
    noLinks(profileRoot);
    await requireDesktopClosed(launcher, signal);
    const app = realpathSync(launcher.command).replace(
      /\/Resources\/runtime\/cli\/bin\/dsh$/,
      ""
    );
    const pnpm = join6(app, "Resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs");
    const executable = join6(app, "MacOS/DeepSeek Harness");
    if (!existsSync2(pnpm)) throw Error("HARNESS_STORE_RECOVERY_NATIVE_PNPM_REQUIRED");
    const inspectPnpm = async (...args) => {
      assertHarnessRecoveryInput(profileRoot, childEnv);
      return (await run(
        executable,
        ["--expose-internals", pnpm, ...harnessRecoveryProbeArgs, ...args],
        {
          cwd: profileRoot,
          env: { ...childEnv, ELECTRON_RUN_AS_NODE: "1" },
          signal,
          timeoutMs: 15e3
        }
      )).trim();
    };
    await verifyHarnessRecoveryScope(
      profileRoot,
      childEnv,
      (key) => inspectPnpm("config", "get", key)
    );
    const currentStore = await inspectPnpm("store", "path");
    const inspectBundles = () => inspectHarnessNativeBundles({
      app,
      executable,
      cwd: profileRoot,
      env: childEnv,
      signal
    });
    const nativeBundlesBefore = json(join6(profileRoot, "package.json")).dsh.profile.bundles.length ? await inspectBundles() : void 0;
    await requireDesktopClosed(launcher, signal);
    return await withHarnessStoreRecovery(
      {
        profile: profileRoot,
        manager,
        currentStore,
        env: childEnv,
        nativeBundlesBefore,
        verifyNativeBundles: nativeBundlesBefore ? async () => {
          if (JSON.stringify(await inspectBundles()) !== JSON.stringify(nativeBundlesBefore))
            throw Error("HARNESS_NATIVE_BUNDLE_ORIGIN_CHANGED");
        } : void 0
      },
      install
    );
  } finally {
    closeSync2(lock);
    unlinkSync3(lockPath);
  }
}

// tools/v2/hosts/host-discovery.mjs
import { existsSync as existsSync4, statSync as statSync3, realpathSync as realpathSync2 } from "node:fs";
import { join as join8, isAbsolute as isAbsolute5 } from "node:path";
import { homedir as homedir4 } from "node:os";
import { spawnSync as spawnSync6 } from "node:child_process";

// tools/v2/hosts/workbuddy-app.mjs
import { accessSync, constants as constants3, existsSync as existsSync3, statSync as statSync2 } from "node:fs";
import { basename as basename5, isAbsolute as isAbsolute4, join as join7 } from "node:path";
import { spawnSync as spawnSync5 } from "node:child_process";
function macAppExecutable(app, {
  readExecutable = (plist) => {
    const result = spawnSync5(
      "/usr/libexec/PlistBuddy",
      ["-c", "Print :CFBundleExecutable", plist],
      { encoding: "utf8", timeout: 1e4 }
    );
    if (result.error || result.status !== 0) throw Error("WORKBUDDY_APP_METADATA_INVALID");
    return result.stdout.replace(/\r?\n$/, "");
  }
} = {}) {
  if (typeof app !== "string" || !isAbsolute4(app) || !app.endsWith(".app"))
    throw Error("WORKBUDDY_APP_INVALID");
  const plist = join7(app, "Contents/Info.plist");
  if (!existsSync3(plist) || !statSync2(plist).isFile())
    throw Error(`WORKBUDDY_APP_METADATA_MISSING: ${plist}`);
  const name2 = readExecutable(plist);
  if (typeof name2 !== "string" || !name2 || [".", ".."].includes(name2) || /[/\\\r\n\0]/.test(name2))
    throw Error("WORKBUDDY_APP_METADATA_INVALID");
  const executable = join7(app, "Contents/MacOS", name2);
  if (!existsSync3(executable) || !statSync2(executable).isFile())
    throw Error(`WORKBUDDY_APP_EXECUTABLE_MISSING: ${executable}`);
  accessSync(executable, constants3.X_OK);
  return executable;
}
function workBuddyExecutable(app, platform = process.platform) {
  if (platform === "darwin") return macAppExecutable(app);
  if (platform !== "win32" || typeof app !== "string" || !isAbsolute4(app) || basename5(app).toLowerCase() !== "workbuddy.exe" || !existsSync3(app) || !statSync2(app).isFile())
    throw Error("WORKBUDDY_NOT_INSTALLED");
  return app;
}
function macProcessPattern(app) {
  if (typeof app !== "string" || !isAbsolute4(app) || !app.endsWith(".app") || /[\r\n\0]/.test(app))
    throw Error("WORKBUDDY_APP_INVALID");
  return "^" + app.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/Contents/";
}
function macWorkBuddyRunning(app, { run: run2 = spawnSync5 } = {}) {
  const result = run2("/usr/bin/pgrep", ["-f", macProcessPattern(app)], {
    encoding: "utf8",
    timeout: 1e4
  });
  if (result.error || ![0, 1].includes(result.status))
    throw Error("WORKBUDDY_PROCESS_CHECK_FAILED");
  return result.status === 0;
}

// tools/v2/hosts/host-discovery.mjs
var file = (path) => {
  try {
    return existsSync4(path) && statSync3(path).isFile();
  } catch {
    return false;
  }
};
function windowsWorkBuddyRegistration(env) {
  if (process.platform !== "win32" || !env.SystemRoot) return [];
  const result = spawnSync6(
    join8(env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `[Console]::OutputEncoding = [Text.Encoding]::UTF8
$entries = foreach ($hive in 'HKCU:', 'HKLM:') {
	$appPath = Get-Item -LiteralPath ($hive + '\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\WorkBuddy.exe') -ErrorAction SilentlyContinue
	if ($appPath) { @{ kind = 'app'; value = $appPath.GetValue('') } }
	$callback = Get-Item -LiteralPath ($hive + '\\Software\\Classes\\workbuddy\\shell\\open\\command') -ErrorAction SilentlyContinue
	if ($callback) { @{ kind = 'callback'; value = $callback.GetValue('') } }
}
ConvertTo-Json -Compress -InputObject @($entries | Where-Object { $_.value -is [string] })`
    ],
    { encoding: "utf8", windowsHide: true, timeout: 1e4 }
  );
  if (result.error || result.status !== 0) return [];
  try {
    return JSON.parse(result.stdout);
  } catch {
    return [];
  }
}
function findWorkBuddyApps({
  platform = process.platform,
  home = homedir4(),
  env = process.env,
  roots,
  registrations = !roots && platform === "win32" ? windowsWorkBuddyRegistration(env) : [],
  validateApp = workBuddyExecutable
} = {}) {
  const directories = roots || (platform === "darwin" ? ["/Applications/WorkBuddy.app", join8(home, "Applications/WorkBuddy.app")] : platform === "win32" ? [
    env.LOCALAPPDATA && join8(env.LOCALAPPDATA, "Programs/WorkBuddy"),
    env.LOCALAPPDATA && join8(env.LOCALAPPDATA, "WorkBuddy"),
    env.ProgramFiles && join8(env.ProgramFiles, "WorkBuddy"),
    env["ProgramFiles(x86)"] && join8(env["ProgramFiles(x86)"], "WorkBuddy")
  ].filter(Boolean) : []);
  const candidates = directories.filter(isAbsolute5).map((root) => platform === "win32" ? join8(root, "WorkBuddy.exe") : root);
  if (platform === "win32") {
    for (const { kind, value } of registrations) {
      if (typeof value !== "string" || /[\r\n\0]/.test(value)) continue;
      const entry = value.trim();
      if (kind === "app") candidates.push(entry.replace(/^"([^"]+)"$/, "$1"));
      if (kind === "callback") {
        const match = /^(?:"([^"]+)"|([^"]+?))\s+(?:"%1"|%1)$/.exec(entry);
        if (match) candidates.push(match[1] ?? match[2]);
      }
    }
  }
  const matches = /* @__PURE__ */ new Map();
  for (const candidate of candidates) {
    try {
      validateApp(candidate, platform);
      const path = realpathSync2(candidate);
      matches.set(platform === "win32" ? path.toLowerCase() : path, path);
    } catch {
    }
  }
  return [...matches.values()];
}
function detectDesktopLauncher({
  platform = process.platform,
  home = homedir4(),
  env = process.env,
  roots
} = {}) {
  if (!["darwin", "win32"].includes(platform)) return void 0;
  const candidates = roots || (platform === "darwin" ? ["/Applications", join8(home, "Applications")].flatMap(
    (root) => ["DeepSeek Harness.app", "DeepSeek-Harness.app"].map((name2) => join8(root, name2))
  ) : platform === "win32" ? [
    env.ProgramFiles,
    env["ProgramFiles(x86)"],
    env.LOCALAPPDATA && join8(env.LOCALAPPDATA, "Programs")
  ].filter(Boolean).flatMap(
    (root) => ["DeepSeek-Harness", "DeepSeek Harness"].map((name2) => join8(root, name2))
  ) : []);
  const matches = candidates.filter(isAbsolute5).flatMap((root) => {
    const executable = platform === "darwin" ? join8(root, "Contents/MacOS/DeepSeek Harness") : join8(root, "DeepSeek Harness.exe");
    const command = platform === "darwin" ? join8(root, "Contents/Resources/runtime/cli/bin/dsh") : join8(root, "resources/runtime/cli/bin/dsh.cmd");
    return file(executable) && file(command) ? [realpathSync2(command)] : [];
  });
  const unique = [...new Set(matches)];
  return unique.length === 1 ? unique[0] : void 0;
}
function detectMacCodex({
  home = homedir4(),
  roots = ["/Applications", join8(home, "Applications")]
} = {}) {
  const matches = roots.flatMap(
    (root) => ["codex", "bin/codex"].map((entry) => join8(root, "Codex.app/Contents/Resources", entry))
  ).filter(file).map((path) => realpathSync2(path));
  const unique = [...new Set(matches)];
  return unique.length === 1 ? unique[0] : void 0;
}

// tools/v2/hosts/installation-choice.mjs
import { existsSync as existsSync5, readFileSync as readFileSync6 } from "node:fs";
import { join as join10 } from "node:path";

// tools/v2/hosts/files.mjs
import { mkdirSync as mkdirSync3, readFileSync as readFileSync5, readdirSync as readdirSync3, writeFileSync as writeFileSync4, lstatSync as lstatSync5 } from "node:fs";
import { dirname as dirname5, join as join9, isAbsolute as isAbsolute6, resolve as resolve2 } from "node:path";
import { createHash as createHash5 } from "node:crypto";
var sha = (bytes2) => createHash5("sha256").update(bytes2).digest("hex");
var json2 = (file2) => JSON.parse(readFileSync5(file2, "utf8"));
function assertNoLinks(path) {
  if (!isAbsolute6(path)) throw Error("ABSOLUTE_PATH_REQUIRED");
  for (let current = resolve2(path); ; current = dirname5(current)) {
    try {
      if (lstatSync5(current).isSymbolicLink()) throw Error("SYMLINK_NOT_ALLOWED");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (current === dirname5(current)) break;
  }
}
function write2(file2, data) {
  mkdirSync3(dirname5(file2), { recursive: true });
  writeFileSync4(
    file2,
    typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, "	") + "\n"
  );
}
function inventory(directory, prefix = "") {
  return readdirSync3(join9(directory, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = [prefix, entry.name].filter(Boolean).join("/");
    if (entry.isSymbolicLink()) throw new Error("SYMLINK_NOT_ALLOWED");
    return entry.isDirectory() ? inventory(directory, path) : [{ path, sha256: sha(readFileSync5(join9(directory, path))) }];
  }).sort((a, b) => a.path.localeCompare(b.path));
}

// tools/v2/hosts/installation-choice.mjs
var expert = "asam-ui-development";
var harnessPackage = "@asam-ui/dsh-development";
var pattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
var expertVersion = (value) => typeof value === "string" && value.length <= 100 && pattern.test(value) ? value : null;
function read(path) {
  try {
    return JSON.parse(readFileSync6(path, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return null;
    throw error;
  }
}
function packageVersion(base, host) {
  const metadata = read(
    join10(
      base,
      host === "harness" ? "package.json" : `.${host === "codex" ? "codex" : "codebuddy"}-plugin/plugin.json`
    )
  );
  return metadata?.name === (host === "harness" ? harnessPackage : expert) ? expertVersion(metadata.version) : null;
}
function installedExpert({ host, configRoot, home, profile, codexInstalled }) {
  if (host === "codex") {
    const selected = codexInstalled.filter(
      (item) => item.pluginId === `${expert}@asam-ui-local`
    );
    if (selected.length > 1) throw Error("CODEX_MULTIPLE_INSTALLATIONS");
    return { installed: selected.length === 1, version: expertVersion(selected[0]?.version) };
  }
  if (host === "harness") {
    if (!/^[-a-zA-Z0-9_]{1,80}$/.test(profile || "")) throw Error("INVALID_PROFILE");
    const root = join10(home, "profiles", profile);
    assertNoLinks(root);
    const target2 = join10(root, "node_modules/@asam-ui/dsh-development");
    const metadata = read(join10(root, "package.json"));
    return {
      installed: existsSync5(target2) || Array.isArray(metadata?.dsh?.profile?.bundles) && metadata.dsh.profile.bundles.includes(harnessPackage) || typeof metadata?.dependencies?.[harnessPackage] === "string",
      version: packageVersion(target2, host)
    };
  }
  assertNoLinks(configRoot);
  const target = join10(configRoot, "plugins/marketplaces/my-experts/plugins", expert);
  assertNoLinks(target);
  const path = join10(configRoot, "mcp.json");
  assertNoLinks(path);
  const config = read(path);
  return {
    installed: existsSync5(target) || Object.hasOwn(config?.mcpServers || {}, "asam-ui"),
    version: packageVersion(target, "workbuddy")
  };
}
function compareExpertVersions(left, right) {
  const a = expertVersion(left)?.match(pattern), b = expertVersion(right)?.match(pattern);
  if (!a || !b) return null;
  for (let index = 1; index <= 3; index++) {
    const x2 = BigInt(a[index]), y2 = BigInt(b[index]);
    if (x2 !== y2) return x2 > y2 ? 1 : -1;
  }
  if (a[4] === b[4]) return 0;
  if (!a[4] || !b[4]) return a[4] ? -1 : 1;
  const x = a[4].split("."), y = b[4].split(".");
  for (let index = 0; index < Math.max(x.length, y.length); index++) {
    if (x[index] === y[index]) continue;
    if (x[index] === void 0 || y[index] === void 0)
      return x[index] === void 0 ? -1 : 1;
    const numericX = /^\d+$/.test(x[index]), numericY = /^\d+$/.test(y[index]);
    if (numericX && numericY) {
      if (BigInt(x[index]) === BigInt(y[index])) continue;
      return BigInt(x[index]) > BigInt(y[index]) ? 1 : -1;
    }
    if (numericX !== numericY) return numericX ? -1 : 1;
    return x[index] > y[index] ? 1 : -1;
  }
  return 0;
}
async function chooseExpertAction({
  current,
  targetVersion,
  requested,
  ask,
  expertLabel = "",
  actionPrompt = "\u8BF7\u8F93\u5165\u7F16\u53F7\uFF1A",
  write: write3 = console.log
}) {
  const versions = [
    `${expertLabel}\u5DF2\u5B89\u88C5\u7248\u672C\uFF1A${current.installed ? current.version || "\u672A\u77E5" : "\u672A\u5B89\u88C5"}`,
    `${expertLabel}\u76EE\u6807\u7248\u672C\uFF1A${targetVersion || "\u672A\u77E5"}`
  ];
  if (["check", "uninstall", "cancel"].includes(requested) || !current.installed) {
    for (const line of versions) write3(line);
    return ["check", "uninstall", "cancel"].includes(requested) ? requested : "install";
  }
  const downgrade = compareExpertVersions(current.version, targetVersion) === 1;
  if (requested === "update") {
    for (const line of versions) write3(line);
    if (downgrade) throw Error("EXPERT_DOWNGRADE_UNSUPPORTED");
    return "update";
  }
  const options2 = downgrade ? ["\u76EE\u6807\u7248\u672C\u4F4E\u4E8E\u5DF2\u5B89\u88C5\u7248\u672C\uFF0C\u4E0D\u652F\u6301\u964D\u7EA7\u3002", "1. \u5378\u8F7D", "2. \u53D6\u6D88\uFF08\u9ED8\u8BA4\uFF09"] : ["\u8BF7\u9009\u62E9\u64CD\u4F5C\uFF1A", "1. \u5347\u7EA7", "2. \u53D6\u6D88\uFF08\u9ED8\u8BA4\uFF09", "3. \u5378\u8F7D"];
  const choice = await ask([...versions, ...options2, actionPrompt].join("\n"));
  if (!choice || choice === "2") return "cancel";
  if (downgrade && choice === "1") return "uninstall";
  if (!downgrade && choice === "1") return "update";
  if (!downgrade && choice === "3") return "uninstall";
  throw Error("INVALID_INSTALL_SELECTION");
}

// tools/v2/hosts/workbuddy-upgrade.mjs
import {
  existsSync as existsSync10,
  readFileSync as readFileSync11,
  writeFileSync as writeFileSync8,
  renameSync as renameSync6,
  unlinkSync as unlinkSync7,
  openSync as openSync5,
  closeSync as closeSync5
} from "node:fs";
import { join as join15, isAbsolute as isAbsolute10, basename as basename6 } from "node:path";
import { pathToFileURL as pathToFileURL2 } from "node:url";
import { randomUUID as randomUUID8, createHash as createHash6 } from "node:crypto";
import { isDeepStrictEqual as equal } from "node:util";

// tools/v2/hosts/workbuddy-install.mjs
import {
  existsSync as existsSync9,
  readFileSync as readFileSync10,
  mkdirSync as mkdirSync7,
  renameSync as renameSync5,
  openSync as openSync4,
  closeSync as closeSync4,
  unlinkSync as unlinkSync6,
  writeFileSync as writeFileSync7
} from "node:fs";
import { dirname as dirname8, isAbsolute as isAbsolute9, join as join14, relative as relative2, resolve as resolve6 } from "node:path";
import { homedir as homedir6 } from "node:os";
import { randomUUID as randomUUID7 } from "node:crypto";

// tools/v2/hosts/lifecycle.mjs
import {
  cpSync as cpSync2,
  existsSync as existsSync6,
  lstatSync as lstatSync6,
  mkdirSync as mkdirSync4,
  readFileSync as readFileSync7,
  renameSync as renameSync3,
  rmSync as rmSync3
} from "node:fs";
import { dirname as dirname6, isAbsolute as isAbsolute7, join as join11, resolve as resolve3 } from "node:path";
function entryStat(path) {
  try {
    return lstatSync6(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
function verify(directory, { allowWorkBuddyUsageMarkers = false } = {}) {
  if (entryStat(directory)?.isSymbolicLink()) throw new Error("SYMLINK_NOT_ALLOWED");
  const receipt = json2(join11(directory, "ownership.json"));
  if (receipt.schemaVersion !== 1 || receipt.owner !== "asam-ui-development" || !["codex", "workbuddy"].includes(receipt.host))
    throw new Error("UNKNOWN_OWNER");
  const expected = receipt.files;
  const actual = inventory(directory).filter(
    (file2) => file2.path !== "ownership.json" && !(allowWorkBuddyUsageMarkers && receipt.host === "workbuddy" && file2.path.startsWith(".in_use/"))
  );
  if (!Array.isArray(expected)) throw new Error("UNKNOWN_OWNER");
  const before = new Map(expected.map((file2) => [file2.path, file2.sha256]));
  if (expected.length > 1e4 || before.size !== expected.length || expected.some(
    (file2) => typeof file2.path !== "string" || !file2.path || isAbsolute7(file2.path) || file2.path.includes("\\") || file2.path.split("/").some((part) => !part || part === ".." || part === ".") || file2.path === "ownership.json" || !/^[a-f0-9]{64}$/.test(file2.sha256)
  ))
    throw new Error("UNKNOWN_OWNER");
  const after = new Map(actual.map((file2) => [file2.path, file2.sha256]));
  const paths2 = [.../* @__PURE__ */ new Set([...before.keys(), ...after.keys()])].filter((path) => before.get(path) !== after.get(path)).sort();
  if (paths2.length) {
    const error = new Error("MODIFIED_CONTENT");
    error.paths = paths2;
    throw error;
  }
  return receipt;
}
if (false) {
  try {
    const [action, slot, source] = process.argv.slice(2);
    const operations = {
      install: () => install(source, slot),
      uninstall: () => uninstall(slot),
      rollback: () => rollback(slot),
      disable: () => setEnabled(slot, false),
      enable: () => setEnabled(slot, true),
      resume: () => recover(slot, "resume"),
      cancel: () => recover(slot, "cancel")
    };
    if (!operations[action]) throw new Error("ACTION_UNSUPPORTED");
    console.log(JSON.stringify(operations[action]()));
  } catch (error) {
    console.error(
      JSON.stringify({
        status: "fail",
        code: error.message,
        slot: process.argv[3],
        preservedPaths: error.paths
      })
    );
    process.exitCode = 1;
  }
}

// tools/v2/hosts/workbuddy-mcp.mjs
var workbuddy_mcp_exports = {};
__export(workbuddy_mcp_exports, {
  installMcp: () => installMcp,
  mcpConfiguration: () => mcpConfiguration,
  mcpOwnership: () => mcpOwnership
});
import {
  existsSync as existsSync7,
  readFileSync as readFileSync8,
  realpathSync as realpathSync3,
  mkdirSync as mkdirSync5,
  openSync as openSync3,
  closeSync as closeSync3,
  writeFileSync as writeFileSync5,
  renameSync as renameSync4,
  unlinkSync as unlinkSync4
} from "node:fs";
import { dirname as dirname7, isAbsolute as isAbsolute8, join as join12, resolve as resolve4 } from "node:path";
import { homedir as homedir5 } from "node:os";
import { randomUUID as randomUUID5 } from "node:crypto";
import { isDeepStrictEqual as isDeepStrictEqual2 } from "node:util";
var record = (value) => value && typeof value === "object" && !Array.isArray(value);
var bytesAt = (path) => existsSync7(path) ? readFileSync8(path) : null;
var sameBytes2 = (left, right) => left === null ? right === null : right !== null && left.equals(right);
function mcpOwnership(configRoot, previous) {
  const path = join12(configRoot, "mcp.json.asam-ui-owner.json");
  assertNoLinks(path);
  const before = bytesAt(path);
  let value = null;
  try {
    value = before ? JSON.parse(before.toString("utf8")) : null;
  } catch {
    throw Error("ASAM_MCP_ENTRY_CONFLICT");
  }
  if (before && !record(value)) throw Error("ASAM_MCP_ENTRY_CONFLICT");
  if (value && (value.schema !== "asam-ui/mcp-owner@1" || !isAbsolute8(value.base || "") || !/^[a-f0-9]{64}$/.test(value.ownershipSHA256 || "") || !record(value.server) || !isAbsolute8(value.server.command || "") || !isDeepStrictEqual2(value.server.args, [join12(value.base, "runtime/mcp-entry.mjs")]) || !isDeepStrictEqual2(value.server.env, { ASAM_AGENT_VALIDATION: "1" }) || Object.keys(value.server).some((key) => !["command", "args", "env"].includes(key)) || previous !== void 0 && !isDeepStrictEqual2(previous, value.server)))
    throw Error("ASAM_MCP_ENTRY_CONFLICT");
  return { path, before, value };
}
function mcpConfiguration(base, command = process.execPath) {
  if (!isAbsolute8(base) || !isAbsolute8(command)) throw Error("ABSOLUTE_PATH_REQUIRED");
  assertNoLinks(base);
  command = realpathSync3(command);
  assertNoLinks(command);
  if (verify(base).host !== "workbuddy") throw Error("WORKBUDDY_PACKAGE_REQUIRED");
  const descriptor = json2(join12(base, "mcpServer.json"));
  if (descriptor.schema !== "asam-ui/mcp-install@1" || descriptor.serverName !== "asam-ui" || descriptor.transport.command !== "node" || JSON.stringify(descriptor.transport.args) !== JSON.stringify(["{{EXPERT_ROOT}}/runtime/mcp-entry.mjs"]) || JSON.stringify(descriptor.transport.env) !== JSON.stringify({ ASAM_AGENT_VALIDATION: "1" }))
    throw Error("MCP_DESCRIPTOR_MISMATCH");
  return {
    command,
    args: [join12(resolve4(base), "runtime/mcp-entry.mjs")],
    env: { ASAM_AGENT_VALIDATION: "1" }
  };
}
function installMcp({
  base,
  configRoot = process.env.WORKBUDDY_CONFIG_DIR || join12(homedir5(), ".workbuddy"),
  command = process.execPath,
  apply = false
} = {}) {
  if (!isAbsolute8(configRoot) || typeof apply !== "boolean") throw Error("INVALID_INSTALL_INPUT");
  const server = mcpConfiguration(base, command);
  const target = join12(configRoot, "mcp.json");
  assertNoLinks(target);
  const before = existsSync7(target) ? readFileSync8(target) : null;
  const value = before ? JSON.parse(before.toString("utf8").replace(/^\uFEFF/, "")) : {};
  if (!record(value) || value.mcpServers !== void 0 && !record(value.mcpServers))
    throw Error("INVALID_MCP_CONFIG");
  const previous = value.mcpServers?.["asam-ui"];
  const ownership = mcpOwnership(configRoot, previous);
  const installedBase = join12(
    configRoot,
    "plugins/marketplaces/my-experts/plugins/asam-ui-development"
  );
  const managedBases = [resolve4(base), resolve4(installedBase)];
  let managed = isDeepStrictEqual2(previous, server);
  if (previous !== void 0 && !managed) {
    if (ownership.value && managedBases.includes(ownership.value.base)) {
      verify(ownership.value.base);
      managed = true;
    } else if (existsSync7(installedBase)) {
      managed = isDeepStrictEqual2(previous, mcpConfiguration(installedBase, command));
    }
    if (!managed) throw Error("ASAM_MCP_ENTRY_CONFLICT");
  }
  const unchanged = isDeepStrictEqual2(previous, server);
  const owner = {
    schema: "asam-ui/mcp-owner@1",
    base: resolve4(base),
    ownershipSHA256: sha(readFileSync8(join12(base, "ownership.json"))),
    server
  };
  const ownerBytes = Buffer.from(JSON.stringify(owner, null, "	") + "\n");
  if (unchanged && (!apply || sameBytes2(ownership.before, ownerBytes)))
    return { status: "unchanged", target };
  const plan = {
    status: "planned",
    target,
    service: "asam-ui",
    operation: previous === void 0 ? "add" : "update",
    server,
    trust: "user-action-required-if-host-requests"
  };
  if (!apply) return plan;
  mkdirSync5(configRoot, { recursive: true });
  const lock = `${target}.asam-install.lock`;
  assertNoLinks(lock);
  const fd = openSync3(lock, "wx");
  const suffix = randomUUID5();
  const temporary = `${target}.asam-incoming-${suffix}`;
  const ownerTemporary = `${ownership.path}.asam-incoming-${suffix}`;
  const backup = before ? `${target}.asam-backup-${suffix}` : null;
  const ownerBackup = ownership.before ? `${ownership.path}.asam-backup-${suffix}` : null;
  let written = false;
  let encoded2;
  try {
    const current = existsSync7(target) ? readFileSync8(target) : null;
    if (before === null ? current !== null : current === null || !before.equals(current))
      throw Error("MCP_CONFIG_CHANGED");
    if (!sameBytes2(ownership.before, bytesAt(ownership.path)))
      throw Error("MCP_CONFIG_CHANGED");
    if (backup) writeFileSync5(backup, before, { flag: "wx", mode: 384 });
    if (ownerBackup) writeFileSync5(ownerBackup, ownership.before, { flag: "wx", mode: 384 });
    value.mcpServers ??= {};
    value.mcpServers["asam-ui"] = server;
    encoded2 = unchanged ? before : Buffer.from(JSON.stringify(value, null, "	") + "\n");
    writeFileSync5(temporary, encoded2, {
      flag: "wx",
      mode: 384
    });
    writeFileSync5(ownerTemporary, ownerBytes, { flag: "wx", mode: 384 });
    const latest = existsSync7(target) ? readFileSync8(target) : null;
    if (before === null ? latest !== null : latest === null || !before.equals(latest))
      throw Error("MCP_CONFIG_CHANGED");
    if (!sameBytes2(ownership.before, bytesAt(ownership.path)))
      throw Error("MCP_CONFIG_CHANGED");
    if (!unchanged) {
      renameSync4(temporary, target);
      written = true;
    }
    renameSync4(ownerTemporary, ownership.path);
    return {
      ...plan,
      status: unchanged ? "unchanged" : "installed",
      backup,
      ownerBackup,
      previousSHA256: before && sha(before),
      restartRequired: true
    };
  } catch (error) {
    if (written && sameBytes2(encoded2, bytesAt(target))) {
      if (before) {
        writeFileSync5(temporary, before, { flag: "wx", mode: 384 });
        renameSync4(temporary, target);
      } else unlinkSync4(target);
    }
    throw error;
  } finally {
    if (existsSync7(temporary)) unlinkSync4(temporary);
    if (existsSync7(ownerTemporary)) unlinkSync4(ownerTemporary);
    closeSync3(fd);
    unlinkSync4(lock);
  }
}
if (false) {
  try {
    const [configRoot, action] = process.argv.slice(2);
    if (action !== void 0 && action !== "--apply") throw Error("EXPECTED_APPLY_FLAG");
    console.log(
      JSON.stringify(
        installMcp({
          base: resolve4(dirname7(fileURLToPath(import.meta.url)), "../../.."),
          configRoot,
          apply: action === "--apply"
        })
      )
    );
  } catch (error) {
    console.log(
      JSON.stringify({
        status: "partial",
        code: error.code || error.message,
        action: "\u4FDD\u7559\u539F\u914D\u7F6E\uFF0C\u6838\u5BF9\u660E\u786E\u5B89\u88C5\u76EE\u5F55\u548C\u51B2\u7A81\u540E\u91CD\u8BD5"
      })
    );
    process.exitCode = 2;
  }
}

// tools/v2/hosts/workbuddy-cache.mjs
import {
  existsSync as existsSync8,
  lstatSync as lstatSync7,
  readFileSync as readFileSync9,
  readdirSync as readdirSync4,
  mkdirSync as mkdirSync6,
  rmdirSync as rmdirSync2,
  unlinkSync as unlinkSync5,
  writeFileSync as writeFileSync6,
  realpathSync as realpathSync4
} from "node:fs";
import { join as join13, resolve as resolve5 } from "node:path";
import { tmpdir as tmpdir3 } from "node:os";
import { randomUUID as randomUUID6 } from "node:crypto";
var pluginId = "asam-ui-development@my-experts";
var object = (value) => value && typeof value === "object" && !Array.isArray(value);
var versionSegment = (value) => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,99}$/.test(value);
var cacheVersion = (value) => value.replaceAll("+", "-");
function registrationFile(path, fallback) {
  assertNoLinks(path);
  const before = existsSync8(path) ? readFileSync9(path) : null;
  const value = before ? JSON.parse(before.toString("utf8").replace(/^\uFEFF/, "")) : fallback;
  if (!object(value)) throw Error("WORKBUDDY_PLUGIN_REGISTRATION_CONFLICT");
  return { path, before, value, after: before };
}
function encoded(value) {
  return Buffer.from(JSON.stringify(value, null, "	") + "\n");
}
function planPluginSettings(configRoot, remove) {
  const file2 = registrationFile(join13(configRoot, "settings.json"), {});
  const enabled = file2.value.enabledPlugins ?? {};
  if (file2.value.enabledPlugins !== void 0 && !object(file2.value.enabledPlugins) || Object.hasOwn(enabled, pluginId) && typeof enabled[pluginId] !== "boolean")
    throw Error("WORKBUDDY_PLUGIN_SETTINGS_CONFLICT");
  if (remove && Object.hasOwn(enabled, pluginId)) {
    delete enabled[pluginId];
    file2.after = encoded(file2.value);
  } else if (!remove && !Object.hasOwn(enabled, pluginId)) {
    file2.value.enabledPlugins = { ...enabled, [pluginId]: true };
    file2.after = encoded(file2.value);
  }
  return file2;
}
function planMarketplace(configRoot) {
  const file2 = registrationFile(join13(configRoot, "plugins/known_marketplaces.json"), {});
  const market = "my-experts";
  const location = join13(configRoot, "plugins/marketplaces", market);
  const entry = file2.value[market];
  const sameLocation = (path) => typeof path === "string" && (process.platform === "win32" ? resolve5(path).toLowerCase() === location.toLowerCase() : resolve5(path) === location);
  if (entry !== void 0) {
    if (entry?.source?.source !== "directory" || !sameLocation(entry.source.path) || !sameLocation(entry.installLocation))
      throw Error("WORKBUDDY_MARKETPLACE_SOURCE_CONFLICT");
  } else {
    file2.value[market] = {
      manifestName: market,
      type: "directory",
      source: { source: "directory", path: location },
      installLocation: location,
      description: "Local WorkBuddy custom experts",
      lastUpdated: (/* @__PURE__ */ new Date()).toISOString(),
      autoUpdate: false
    };
    file2.after = encoded(file2.value);
  }
  return file2;
}
function planWorkBuddyCache({
  source,
  configRoot,
  readOnly = false,
  action = "refresh"
}) {
  const register = action === "register";
  const remove = action === "remove";
  const file2 = registrationFile(join13(configRoot, "plugins/installed_plugins.json"), {
    version: 2,
    plugins: {}
  });
  const { path, before, value: registry } = file2;
  if (!object(registry.plugins)) throw Error("WORKBUDDY_CACHE_REGISTRY_CONFLICT");
  const records = Object.hasOwn(registry.plugins, pluginId) ? registry.plugins[pluginId] : [];
  if (!Array.isArray(records) || records.some((record3) => !object(record3)))
    throw Error("WORKBUDDY_CACHE_REGISTRY_CONFLICT");
  if (!records.length && !register) return null;
  const users = records.filter((record3) => record3.scope === "user");
  if (records.length > 0 && users.length !== 1 || records.some((record3) => record3.scope === "managed") || remove && records.length !== 1)
    throw Error("WORKBUDDY_CACHE_SCOPE_CONFLICT");
  const record2 = users[0];
  const metadata = remove ? { name: "asam-ui-development", version: record2.version } : JSON.parse(readFileSync9(join13(source, ".codebuddy-plugin/plugin.json")));
  if (metadata.name !== "asam-ui-development" || !versionSegment(metadata.version) || !record2 && registry.version !== 2)
    throw Error("WORKBUDDY_CACHE_VERSION_CONFLICT");
  const root = join13(configRoot, "plugins/cache/my-experts/asam-ui-development");
  if (record2 && (!versionSegment(record2.version) || typeof record2.installPath !== "string" || resolve5(record2.installPath) !== join13(root, cacheVersion(record2.version))))
    throw Error("WORKBUDDY_CACHE_PATH_CONFLICT");
  const target = join13(root, cacheVersion(metadata.version));
  const previous = record2 ? join13(root, cacheVersion(record2.version)) : target;
  const snapshots = [];
  for (const slot of /* @__PURE__ */ new Set([previous, target])) {
    assertNoLinks(slot);
    if (!existsSync8(slot)) continue;
    if (!readOnly) assertCacheIdle(slot);
    if (verify(slot, { allowWorkBuddyUsageMarkers: readOnly }).host !== "workbuddy")
      throw Error("WORKBUDDY_CACHE_OWNER_CONFLICT");
    const installed = JSON.parse(readFileSync9(join13(slot, ".codebuddy-plugin/plugin.json")));
    if (installed.name !== metadata.name || !versionSegment(installed.version) || join13(root, cacheVersion(installed.version)) !== slot)
      throw Error("WORKBUDDY_CACHE_VERSION_CONFLICT");
    snapshots.push({
      path: slot,
      ownershipSHA256: sha(readFileSync9(join13(slot, "ownership.json")))
    });
  }
  const same3 = !remove && existsSync8(target) && readFileSync9(join13(target, "ownership.json")).equals(
    readFileSync9(join13(source, "ownership.json"))
  );
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const updated = {
    ...record2 ?? { scope: "user", installedAt: now, lastUpdated: now },
    installPath: target,
    version: metadata.version
  };
  if (record2 && Object.hasOwn(record2, "resolvedVersion"))
    updated.resolvedVersion = metadata.version;
  if (remove) delete registry.plugins[pluginId];
  else registry.plugins[pluginId] = record2 ? records.map((item) => item === record2 ? updated : item) : [updated];
  const unchanged = JSON.stringify(record2) === JSON.stringify(updated);
  const registration = register ? [planMarketplace(configRoot), planPluginSettings(configRoot, false)] : [];
  if (remove) registration.push(planPluginSettings(configRoot, true));
  return {
    path,
    before,
    after: unchanged && !remove ? before : encoded(registry),
    registration,
    target,
    previous,
    root: join13(configRoot, "plugins/cache"),
    same: same3,
    snapshots
  };
}
function assertRegistrationUnchanged({ path, before }) {
  assertNoLinks(path);
  const current = existsSync8(path) ? readFileSync9(path) : null;
  if (before === null ? current !== null : !current?.equals(before))
    throw Error("EXPERT_REGISTRY_CHANGED");
}
function assertWorkBuddyCacheUnchanged(cache) {
  for (const file2 of [cache, ...cache.registration]) assertRegistrationUnchanged(file2);
  for (const snapshot of cache.snapshots) {
    assertNoLinks(snapshot.path);
    assertCacheIdle(snapshot.path);
    verify(snapshot.path);
    if (sha(readFileSync9(join13(snapshot.path, "ownership.json"))) !== snapshot.ownershipSHA256)
      throw Error("EXPERT_SOURCE_CHANGED");
  }
  if (!cache.snapshots.some((entry) => entry.path === cache.target) && existsSync8(cache.target))
    throw Error("EXPERT_SOURCE_CHANGED");
}
function assertCacheIdle(slot) {
  const markers = join13(slot, ".in_use");
  assertNoLinks(markers);
  if (!existsSync8(markers)) return;
  const entries = readdirSync4(markers);
  if (!entries.length) return;
  const groups = { active: [], stale: [], unknown: 0 };
  for (const entry of entries) {
    const status = workBuddyUsageStatus(markers, entry);
    if (status === "unknown") groups.unknown++;
    else groups[status].push(entry);
  }
  const detail = [
    groups.active.length && `\u6D3B\u8DC3 PID ${groups.active.join(", ")}`,
    groups.stale.length && `PID \u5DF2\u4E0D\u5B58\u5728 ${groups.stale.join(", ")}`,
    groups.unknown && `\u65E0\u6CD5\u6838\u5B9E ${groups.unknown} \u4E2A\u6807\u8BB0`
  ].filter(Boolean).join("\uFF1B");
  throw Error(`WORKBUDDY_CACHE_IN_USE: ${detail}`);
}
function workBuddyUsageStatus(markers, entry) {
  if (!/^[1-9][0-9]{0,9}$/.test(entry)) return "unknown";
  const pid = Number(entry);
  if (pid > 2147483647) return "unknown";
  try {
    const path = join13(markers, entry);
    const stat = lstatSync7(path);
    if (!stat.isFile() || stat.size > 1024) return "unknown";
    if (JSON.parse(readFileSync9(path, "utf8")).pid !== pid) return "unknown";
  } catch {
    return "unknown";
  }
  try {
    process.kill(pid, 0);
    return "active";
  } catch (error) {
    return error.code === "ESRCH" ? "stale" : "unknown";
  }
}
function lockWorkBuddyCache(cache) {
  const locks = [];
  const release = () => {
    for (const { path, token } of locks.reverse()) {
      const record2 = join13(path, "lock.json");
      assertNoLinks(record2);
      if (JSON.parse(readFileSync9(record2)).lockId !== token)
        throw Error("WORKBUDDY_CACHE_LOCK_CHANGED");
      unlinkSync5(record2);
      rmdirSync2(path);
    }
  };
  try {
    const names = [.../* @__PURE__ */ new Set([cache.root, cache.target])].sort().map((path) => `kylin-plugin-cache-${sha(resolve5(path)).slice(0, 16)}`);
    names.push(`installed-plugins-registry-${sha(resolve5(cache.path)).slice(0, 16)}`);
    for (const name2 of names) {
      const path = join13(realpathSync4(tmpdir3()), `${name2}.lock`);
      assertNoLinks(path);
      try {
        mkdirSync6(path);
      } catch (error) {
        if (error.code === "EEXIST") throw Error("WORKBUDDY_CACHE_BUSY");
        throw error;
      }
      const token = randomUUID6();
      try {
        writeFileSync6(
          join13(path, "lock.json"),
          JSON.stringify({ lockId: token, pid: process.pid, timestamp: Date.now() }),
          { flag: "wx", mode: 384 }
        );
      } catch (error) {
        rmdirSync2(path);
        throw error;
      }
      locks.push({ path, token });
    }
    return release;
  } catch (error) {
    release();
    throw error;
  }
}

// tools/v2/hosts/workbuddy-install.mjs
var id = "asam-ui-development";
var outside = (root, path) => {
  const rel = relative2(root, path);
  return isAbsolute9(rel) || rel === ".." || rel.startsWith("..\\") || rel.startsWith("../");
};
var object2 = (value) => value && typeof value === "object" && !Array.isArray(value);
function copy(source, target) {
  for (const file2 of inventory(source))
    write2(join14(target, file2.path), readFileSync10(join14(source, file2.path)));
  verify(target);
}
function replaceRegistry(path, bytes2) {
  assertNoLinks(path);
  mkdirSync7(dirname8(path), { recursive: true });
  const temporary = `${path}.asam-incoming-${randomUUID7()}`;
  writeFileSync7(temporary, bytes2, { flag: "wx", mode: 384 });
  try {
    renameSync5(temporary, path);
  } finally {
    if (existsSync9(temporary)) unlinkSync6(temporary);
  }
}
function installExpert({
  source,
  configRoot = process.env.WORKBUDDY_CONFIG_DIR || join14(homedir6(), ".workbuddy"),
  userId,
  apply = false
} = {}, { lockCache = lockWorkBuddyCache } = {}) {
  if (!isAbsolute9(source) || !isAbsolute9(configRoot) || typeof apply !== "boolean" || !/^[-a-zA-Z0-9_]{1,100}$/.test(userId || ""))
    throw Error("EXPLICIT_INSTALL_INPUT_REQUIRED");
  source = resolve6(source);
  configRoot = resolve6(configRoot);
  assertNoLinks(source);
  assertNoLinks(configRoot);
  if (!outside(source, configRoot) || !outside(configRoot, source))
    throw Error("SEPARATE_SOURCE_REQUIRED");
  if (verify(source).host !== "workbuddy") throw Error("WORKBUDDY_PACKAGE_REQUIRED");
  const target = join14(configRoot, "plugins/marketplaces/my-experts/plugins", id);
  const marketPath = join14(
    configRoot,
    "plugins/marketplaces/my-experts/.codebuddy-plugin/marketplace.json"
  );
  const listPath = join14(configRoot, "experts/custom", userId, "experts.json");
  const cache = planWorkBuddyCache({ source, configRoot, readOnly: !apply, action: "register" });
  for (const path of [target, marketPath, listPath]) assertNoLinks(path);
  const oldBytes = [marketPath, listPath].map(
    (path) => existsSync9(path) ? readFileSync10(path) : null
  );
  const market = oldBytes[0] ? JSON.parse(oldBytes[0].toString("utf8").replace(/^\uFEFF/, "")) : { name: "my-experts", plugins: [] };
  const list = oldBytes[1] ? JSON.parse(oldBytes[1].toString("utf8").replace(/^\uFEFF/, "")) : [];
  if (!object2(market) || market.name !== "my-experts" || !Array.isArray(market.plugins) || !Array.isArray(list) || list.some((entry2) => typeof entry2 !== "string") || market.plugins.some((entry2) => !object2(entry2)) || market.plugins.filter((entry2) => entry2.name === id).length > 1)
    throw Error("EXPERT_REGISTRY_CONFLICT");
  const sourceHash = sha(readFileSync10(join14(source, "ownership.json")));
  let same3 = false;
  if (existsSync9(target)) {
    verify(target);
    same3 = sha(readFileSync10(join14(target, "ownership.json"))) === sourceHash;
  }
  const entry = {
    name: id,
    source: `./plugins/${id}`,
    description: json2(join14(source, ".codebuddy-plugin/plugin.json")).description
  };
  const previousEntry = market.plugins.find((item) => item.name === id);
  if (previousEntry && previousEntry.source !== entry.source)
    throw Error("EXPERT_SOURCE_CONFLICT");
  if (previousEntry) Object.assign(previousEntry, entry);
  else market.plugins.push(entry);
  if (!list.includes(id)) list.push(id);
  const plan = {
    status: "planned",
    source,
    target,
    configRoot,
    userId,
    operation: same3 ? "reuse" : "install",
    ownershipSHA256: sourceHash,
    hostObservation: "pending"
  };
  if (!same3 && existsSync9(target) || cache.snapshots.length && !cache.same)
    plan.operation = "update";
  plan.runtimeCache = { target: cache.target, previous: cache.previous, reuse: cache.same };
  if (!apply) return plan;
  const incoming = join14(configRoot, "installation-staging", id);
  const cacheIncoming = join14(configRoot, "installation-staging", `${id}-cache`);
  assertNoLinks(incoming);
  assertNoLinks(cacheIncoming);
  if (existsSync9(incoming)) throw Error("EXPERT_RECOVERY_REQUIRED");
  if (existsSync9(cacheIncoming)) throw Error("EXPERT_RECOVERY_REQUIRED");
  mkdirSync7(configRoot, { recursive: true });
  const lock = join14(configRoot, "asam-expert-install.lock");
  assertNoLinks(lock);
  const backup = join14(configRoot, "installation-backups", id, randomUUID7());
  assertNoLinks(backup);
  const transaction = join14(backup, "transaction.json");
  const fd = openSync4(lock, "wx");
  let movedOld = false, movedNew = false, movedCacheOld = false, movedCacheNew = false;
  const writtenMetadata = [];
  const writtenRegistration = [];
  const registration = [cache, ...cache.registration].filter((file2) => file2.before !== file2.after);
  let releaseCache;
  try {
    releaseCache = lockCache(cache);
    assertWorkBuddyCacheUnchanged(cache);
    if (!same3 || !cache.same || registration.length)
      write2(transaction, { ...plan, phase: "copying", incoming, cacheIncoming, backup });
    if (!cache.same) {
      copy(source, cacheIncoming);
      if (sha(readFileSync10(join14(cacheIncoming, "ownership.json"))) !== sourceHash)
        throw Error("EXPERT_SOURCE_CHANGED");
    }
    for (let n = 0; n < oldBytes.length; n++) {
      const path = [marketPath, listPath][n];
      const current = existsSync9(path) ? readFileSync10(path) : null;
      if (oldBytes[n] === null ? current !== null : current === null || !oldBytes[n].equals(current))
        throw Error("EXPERT_REGISTRY_CHANGED");
    }
    if (!same3) {
      copy(source, incoming);
      if (sha(readFileSync10(join14(incoming, "ownership.json"))) !== sourceHash)
        throw Error("EXPERT_SOURCE_CHANGED");
      if (existsSync9(target)) {
        verify(target);
        mkdirSync7(backup, { recursive: true });
        renameSync5(target, join14(backup, "expert"));
        movedOld = true;
      }
      mkdirSync7(dirname8(target), { recursive: true });
      renameSync5(incoming, target);
      movedNew = true;
    }
    if (!cache.same) {
      assertWorkBuddyCacheUnchanged(cache);
      if (existsSync9(cache.target)) {
        verify(cache.target);
        mkdirSync7(backup, { recursive: true });
        renameSync5(cache.target, join14(backup, "cache"));
        movedCacheOld = true;
      }
      mkdirSync7(dirname8(cache.target), { recursive: true });
      renameSync5(cacheIncoming, cache.target);
      movedCacheNew = true;
    }
    for (const [n, path, value] of [
      [0, marketPath, market],
      [1, listPath, list]
    ]) {
      const encoded2 = JSON.stringify(value, null, "	") + "\n";
      if (oldBytes[n] && oldBytes[n].toString("utf8") === encoded2) continue;
      const current = existsSync9(path) ? readFileSync10(path) : null;
      if (oldBytes[n] === null ? current !== null : current === null || !oldBytes[n].equals(current))
        throw Error("EXPERT_REGISTRY_CHANGED");
      if (oldBytes[n]) write2(join14(backup, `registry-${n}.json`), oldBytes[n]);
      replaceRegistry(path, encoded2);
      writtenMetadata.push(n);
    }
    for (const file2 of registration) {
      assertRegistrationUnchanged(file2);
      if (file2.before)
        write2(join14(backup, "plugin-registration", relative2(configRoot, file2.path)), file2.before);
      replaceRegistry(file2.path, file2.after);
      writtenRegistration.push(file2);
    }
    const mcp = installMcp({ base: target, configRoot, apply: true });
    if (existsSync9(transaction))
      write2(transaction, { ...plan, phase: "completed", incoming, backup, mcp });
    return {
      ...plan,
      status: same3 && cache.same && writtenRegistration.length === 0 && writtenMetadata.length === 0 && mcp.status === "unchanged" ? "unchanged" : "installed",
      backup: existsSync9(backup) ? backup : null,
      mcp,
      restartRequired: true
    };
  } catch (error) {
    for (const file2 of writtenRegistration.reverse()) {
      assertRegistrationUnchanged({ path: file2.path, before: file2.after });
      if (file2.before) replaceRegistry(file2.path, file2.before);
      else unlinkSync6(file2.path);
    }
    if (movedCacheNew) {
      mkdirSync7(backup, { recursive: true });
      renameSync5(cache.target, join14(backup, "failed-cache"));
    }
    if (movedCacheOld) renameSync5(join14(backup, "cache"), cache.target);
    if (existsSync9(cacheIncoming)) {
      mkdirSync7(backup, { recursive: true });
      renameSync5(cacheIncoming, join14(backup, "cache-staging"));
    }
    for (const n of writtenMetadata) {
      const path = [marketPath, listPath][n];
      if (oldBytes[n]) replaceRegistry(path, oldBytes[n]);
      else unlinkSync6(path);
    }
    if (movedNew) {
      mkdirSync7(backup, { recursive: true });
      renameSync5(target, join14(backup, "failed-candidate"));
    }
    if (movedOld) renameSync5(join14(backup, "expert"), target);
    if (existsSync9(transaction))
      write2(transaction, {
        ...plan,
        phase: "failed-preserved",
        incoming,
        backup,
        code: error.code || error.message
      });
    throw error;
  } finally {
    try {
      releaseCache?.();
    } finally {
      closeSync4(fd);
      unlinkSync6(lock);
    }
  }
}
if (false) {
  try {
    const [configRoot, userId, action] = process.argv.slice(2);
    if (action !== void 0 && action !== "--apply") throw Error("EXPECTED_APPLY_FLAG");
    console.log(
      JSON.stringify(
        installExpert({
          source: resolve6(dirname8(fileURLToPath(import.meta.url)), "../../.."),
          configRoot,
          userId,
          apply: action === "--apply"
        })
      )
    );
  } catch (error) {
    console.log(
      JSON.stringify({
        status: "partial",
        code: error.code || error.message,
        action: "\u4FDD\u7559\u73B0\u573A\uFF1B\u786E\u8BA4 WorkBuddy \u5DF2\u9000\u51FA\u3001\u5B8C\u6574\u5305\u548C\u7528\u6237 ID \u540E\u91CD\u8BD5"
      })
    );
    process.exitCode = 2;
  }
}

// tools/v2/hosts/workbuddy-upgrade.mjs
var bytes = (path) => existsSync10(path) ? readFileSync11(path) : null;
var same = (a, b) => a === null ? b === null : b !== null && a.equals(b);
var object3 = (value) => value && typeof value === "object" && !Array.isArray(value);
var sha2 = (value) => createHash6("sha256").update(value).digest("hex");
var parse = (value) => {
  try {
    return JSON.parse(value.toString("utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw Error("INVALID_MCP_CONFIG");
  }
};
function serviceParts(previous, expected) {
  if (!object3(previous)) throw Error("ASAM_MCP_ENTRY_CONFLICT");
  const core = Object.fromEntries(["command", "args", "env"].map((key) => [key, previous[key]]));
  const extra = Object.fromEntries(
    Object.entries(previous).filter(([key]) => !["command", "args", "env"].includes(key))
  );
  if (Object.entries(extra).some(
    ([key, value]) => !(["enabled", "disabled"].includes(key) && typeof value === "boolean") && !(key === "type" && value === "stdio")
  ) || !equal(core.args, expected.args) || !equal(core.env, expected.env) || !isAbsolute10(core.command || ""))
    throw Error("ASAM_MCP_ENTRY_CONFLICT");
  return { core, extra };
}
async function managedWorkBuddyService({ source, configRoot, service }) {
  const tools = source && join15(source, "tools/v2/hosts");
  const verify2 = tools ? (await import(pathToFileURL2(join15(tools, "lifecycle.mjs")))).verify : verify;
  const { mcpConfiguration: mcpConfiguration2, mcpOwnership: mcpOwnership2 } = tools ? await import(pathToFileURL2(join15(tools, "workbuddy-mcp.mjs"))) : workbuddy_mcp_exports;
  const installed = join15(
    configRoot,
    "plugins/marketplaces/my-experts/plugins/asam-ui-development"
  );
  const target = join15(configRoot, "mcp.json");
  assertNoLinks(installed);
  assertNoLinks(target);
  const before = bytes(target);
  const config = before ? parse(before) : {};
  if (!object3(config) || config.mcpServers !== void 0 && !object3(config.mcpServers))
    throw Error("INVALID_MCP_CONFIG");
  const previous = service ?? config.mcpServers?.["asam-ui"];
  if (previous === void 0) return null;
  if (!object3(previous) || !existsSync10(installed)) throw Error("ASAM_MCP_ENTRY_CONFLICT");
  if (verify2(installed).host !== "workbuddy") throw Error("ASAM_MCP_ENTRY_CONFLICT");
  const metadata = parse(readFileSync11(join15(installed, ".codebuddy-plugin/plugin.json")));
  if (metadata.name !== "asam-ui-development") throw Error("ASAM_MCP_ENTRY_CONFLICT");
  const expected = mcpConfiguration2(installed);
  const { core, extra } = serviceParts(previous, expected);
  const owner = mcpOwnership2(configRoot, core);
  if (!owner.value && core.command !== expected.command && !["node", "node.exe"].includes(basename6(core.command).toLowerCase()))
    throw Error("ASAM_MCP_ENTRY_CONFLICT");
  if (owner.value && (owner.value.base !== installed || owner.value.ownershipSHA256 !== sha2(readFileSync11(join15(installed, "ownership.json")))))
    throw Error("ASAM_MCP_ENTRY_CONFLICT");
  return { target, config, before, previous, core, extra, expected, owner };
}
var paths = (root) => ({
  lock: join15(root, "asam-ui-upgrade.lock"),
  pending: join15(root, "asam-ui-upgrade.pending.json")
});
function assertInactive(record2) {
  if (record2?.schema !== "asam-ui/selected-upgrade@1" || !Number.isSafeInteger(record2.pid) || record2.pid <= 0 || !/^[-a-f0-9]{36}$/.test(record2.token || ""))
    throw Error("MCP_CONFIG_CHANGED");
  try {
    process.kill(record2.pid, 0);
  } catch (error) {
    if (error.code === "ESRCH") return;
    throw Error("INSTALLATION_IN_PROGRESS");
  }
  throw Error("INSTALLATION_IN_PROGRESS");
}
async function settle({ source, configRoot, pending, originalBytes }) {
  const base = join15(configRoot, "plugins/marketplaces/my-experts/plugins/asam-ui-development");
  if (pending.root !== configRoot || !["update", "uninstall"].includes(pending.action))
    throw Error("MCP_CONFIG_CHANGED");
  const shape = {
    args: [join15(base, "runtime/mcp-entry.mjs")],
    env: { ASAM_AGENT_VALIDATION: "1" }
  };
  const { core, extra } = serviceParts(pending.previous, shape);
  if (Object.keys(serviceParts(pending.expected, shape).extra).length)
    throw Error("MCP_CONFIG_CHANGED");
  const stagedService = pending.staged ?? pending.expected;
  if (Object.keys(serviceParts(stagedService, shape).extra).length || pending.staged !== void 0 && !equal(stagedService, pending.ownerBeforeSHA256 === null ? pending.expected : core))
    throw Error("MCP_CONFIG_CHANGED");
  const target = join15(configRoot, "mcp.json"), ownerPath = join15(configRoot, "mcp.json.asam-ui-owner.json");
  assertNoLinks(target);
  assertNoLinks(ownerPath);
  assertNoLinks(base);
  const currentBytes = bytes(target), current = currentBytes && parse(currentBytes), ownerAfter = bytes(ownerPath);
  if (!object3(current)) throw Error("MCP_CONFIG_CHANGED");
  if (pending.ownerBeforeSHA256 !== null && !/^[a-f0-9]{64}$/.test(pending.ownerBeforeSHA256 || ""))
    throw Error("MCP_CONFIG_CHANGED");
  if (pending.action === "uninstall" && !Object.hasOwn(current.mcpServers || {}, "asam-ui") && !existsSync10(base) && // The original package retains an existing owner receipt on uninstall.
  (ownerAfter === null || sha2(ownerAfter) === pending.ownerBeforeSHA256))
    return;
  const committed = (ownerAfter === null ? null : sha2(ownerAfter)) !== pending.ownerBeforeSHA256;
  const desired = committed ? { ...pending.expected, ...extra } : pending.previous;
  const actual = current.mcpServers?.["asam-ui"];
  if (!equal(actual, pending.expected) && !equal(actual, desired) && !(!committed && equal(actual, stagedService)))
    throw Error("MCP_CONFIG_CHANGED");
  const trusted = await managedWorkBuddyService({
    source,
    configRoot,
    service: committed ? pending.expected : pending.previous
  });
  if (!trusted || committed && !trusted.owner.value) throw Error("MCP_CONFIG_CHANGED");
  current.mcpServers["asam-ui"] = desired;
  replace(
    target,
    !committed && originalBytes && equal(current, parse(originalBytes)) ? originalBytes : Buffer.from(JSON.stringify(current, null, "	") + "\n"),
    currentBytes
  );
}
async function resumePending(source, configRoot) {
  const path = paths(configRoot);
  assertNoLinks(path.lock);
  assertNoLinks(path.pending);
  const lockBytes = bytes(path.lock), pendingBytes = bytes(path.pending);
  if (!lockBytes && !pendingBytes) return;
  const lock = lockBytes && parse(lockBytes), pending = pendingBytes && parse(pendingBytes);
  assertInactive(lock || pending);
  if (pending) {
    if (pending.schema !== "asam-ui/selected-upgrade@1" || lock && (lock.token !== pending.token || lock.pid !== pending.pid))
      throw Error("MCP_CONFIG_CHANGED");
    await settle({ source, configRoot, pending });
    if (!same(bytes(path.pending), pendingBytes)) throw Error("MCP_CONFIG_CHANGED");
    unlinkSync7(path.pending);
  }
  if (lockBytes) {
    if (!same(bytes(path.lock), lockBytes)) throw Error("MCP_CONFIG_CHANGED");
    unlinkSync7(path.lock);
  }
}
function replace(path, value, previous) {
  assertNoLinks(path);
  if (!same(bytes(path), previous)) throw Error("MCP_CONFIG_CHANGED");
  const incoming = `${path}.incoming-${randomUUID8()}`;
  writeFileSync8(incoming, value, { flag: "wx", mode: 384 });
  try {
    renameSync6(incoming, path);
  } finally {
    if (existsSync10(incoming)) unlinkSync7(incoming);
  }
}
async function upgradeWorkBuddy({ source, configRoot, userId, action = "update", run: run2 }) {
  if (!["update", "uninstall"].includes(action)) throw Error("INSTALL_ACTION_UNSUPPORTED");
  const updateCache = action === "update" && userId;
  const cache = updateCache ? planWorkBuddyCache({ source, configRoot }) : null;
  const releaseCache = cache ? lockWorkBuddyCache(cache) : void 0;
  try {
    if (cache) assertWorkBuddyCacheUnchanged(cache);
    const deployExpert = cache ? (input) => installExpert(input, {
      lockCache: (plan) => {
        if (plan.path !== cache.path || plan.target !== cache.target || plan.root !== cache.root)
          throw Error("EXPERT_REGISTRY_CHANGED");
      }
    }) : installExpert;
    return await withManagedWorkBuddyService({ source, configRoot, action }, async () => {
      let installed;
      const report = await run2(
        updateCache ? (input) => installed = deployExpert(input) : void 0
      );
      if (updateCache && report?.status === "pass") {
        installed ??= deployExpert({ source, configRoot, userId, apply: true });
        report.runtimeCache = installed.runtimeCache ?? null;
        report.cacheRefreshBackup = installed.backup;
      }
      return report;
    });
  } finally {
    releaseCache?.();
  }
}
async function withManagedWorkBuddyService({ source, configRoot, action }, execute) {
  await resumePending(source, configRoot);
  const state = await managedWorkBuddyService({ source, configRoot });
  if (!state) return execute();
  const { target, config, before, previous, core, expected, owner } = state;
  if (equal(previous, expected)) return execute();
  const { lock: lockPath, pending: pendingPath } = paths(configRoot);
  assertNoLinks(lockPath);
  assertNoLinks(pendingPath);
  const lock = openSync5(lockPath, "wx");
  const stagedService = owner.value ? core : expected;
  const pending = {
    schema: "asam-ui/selected-upgrade@1",
    pid: process.pid,
    token: randomUUID8(),
    root: configRoot,
    action,
    previous,
    expected,
    staged: stagedService,
    ownerBeforeSHA256: owner.before === null ? null : sha2(owner.before)
  };
  let staged = false, intent = false, settled = false;
  try {
    writeFileSync8(
      lock,
      JSON.stringify({ schema: pending.schema, pid: pending.pid, token: pending.token })
    );
    writeFileSync8(pendingPath, JSON.stringify(pending), { flag: "wx", mode: 384 });
    intent = true;
    if (!same(bytes(owner.path), owner.before)) throw Error("MCP_CONFIG_CHANGED");
    config.mcpServers["asam-ui"] = stagedService;
    replace(target, Buffer.from(JSON.stringify(config, null, "	") + "\n"), before);
    staged = true;
    return await execute();
  } finally {
    try {
      if (staged) await settle({ source, configRoot, pending, originalBytes: before });
      if (intent) unlinkSync7(pendingPath);
      settled = true;
    } finally {
      closeSync5(lock);
      if (settled) unlinkSync7(lockPath);
    }
  }
}

// tools/v2/hosts/codex-oneclick.mjs
import {
  existsSync as existsSync15,
  mkdirSync as mkdirSync11,
  readFileSync as readFileSync14,
  realpathSync as realpathSync7,
  writeFileSync as writeFileSync12,
  renameSync as renameSync9,
  openSync as openSync7,
  closeSync as closeSync7,
  unlinkSync as unlinkSync10
} from "node:fs";
import { dirname as dirname12, isAbsolute as isAbsolute14, join as join19, resolve as resolve10, relative as relative5, sep as sep4 } from "node:path";
import { homedir as homedir9 } from "node:os";
import { randomUUID as randomUUID11 } from "node:crypto";

// tools/v2/hosts/ocr-tool.mjs
import { createHash as createHash7, randomUUID as randomUUID9 } from "node:crypto";
import {
  chmodSync,
  copyFileSync as copyFileSync3,
  closeSync as closeSync6,
  existsSync as existsSync12,
  lstatSync as lstatSync8,
  mkdirSync as mkdirSync8,
  openSync as openSync6,
  readFileSync as readFileSync12,
  rmdirSync as rmdirSync3,
  realpathSync as realpathSync6,
  renameSync as renameSync7,
  unlinkSync as unlinkSync8,
  writeFileSync as writeFileSync9,
  writeSync
} from "node:fs";
import { basename as basename7, dirname as dirname10, isAbsolute as isAbsolute12, join as join16, resolve as resolve8 } from "node:path";
import { homedir as homedir7 } from "node:os";
import { fileURLToPath } from "node:url";

// tools/v2/hosts/host-runtime.mjs
import { existsSync as existsSync11, realpathSync as realpathSync5 } from "node:fs";
import { dirname as dirname9, resolve as resolve7, relative as relative3, isAbsolute as isAbsolute11, sep as sep2 } from "node:path";
function canonical(path) {
  let current = resolve7(path);
  const tail = [];
  while (!existsSync11(current) && current !== dirname9(current)) {
    tail.unshift(current.slice(dirname9(current).length + 1));
    current = dirname9(current);
  }
  return resolve7(realpathSync5(current), ...tail);
}
function foreignDependency(path, host, env = process.env) {
  if (!path || !isAbsolute11(path)) return false;
  const value = canonical(path).replaceAll("\\", "/").toLowerCase();
  const other = host === "codex" ? "workbuddy" : "codex";
  if (new RegExp(`/(?:\\.${other}|${other}|${other}\\.app)(?:/|$)`).test(value)) return true;
  if (/\/(?:\.cursor|cursor\.app|\.trae|trae\.app|\.vscode|visual studio code\.app)(?:\/|$)/.test(
    value
  ))
    return true;
  const foreignRoot = host === "codex" ? env.WORKBUDDY_CONFIG_DIR : env.CODEX_HOME;
  if (foreignRoot && isAbsolute11(foreignRoot)) {
    const rel = relative3(canonical(foreignRoot), canonical(path));
    if (!rel || !isAbsolute11(rel) && rel !== ".." && !rel.startsWith(`..${sep2}`)) return true;
  }
  const app = value.match(/^(.+?\.app)\//)?.[1];
  return Boolean(app && !app.endsWith(`/${host}.app`));
}
function assertHostRuntime(host, env = process.env) {
  if (foreignDependency(process.execPath, host, env))
    throw Error(
      `NODE_FOREIGN_APPLICATION: \u4E0D\u80FD\u4F7F\u7528\u5176\u4ED6\u5E94\u7528\u7684\u79C1\u6709 Node\uFF1A${process.execPath}\uFF1B\u8BF7\u4F7F\u7528\u5F53\u524D\u5E73\u53F0\u81EA\u5E26 Node \u6216 PATH \u4E2D\u7684\u7CFB\u7EDF Node\u3002`
    );
}

// tools/v2/hosts/ocr-archive.mjs
import { gunzipSync } from "node:zlib";
function ocrArchive(bytes2, expectedBytes) {
  let tar;
  try {
    tar = gunzipSync(bytes2, { maxOutputLength: expectedBytes + 1024 * 1024 });
  } catch {
    throw Error("TOOL_ARCHIVE_INVALID");
  }
  let binary;
  for (let offset = 0; offset + 512 <= tar.length; ) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const name2 = header.subarray(0, 100).toString("utf8").split("\0")[0];
    const prefix = header.subarray(345, 500).toString("utf8").split("\0")[0];
    const sizeText = header.subarray(124, 136).toString("ascii").replace(/\0.*$/, "").trim();
    if (!/^[0-7]+$/.test(sizeText)) throw Error("TOOL_ARCHIVE_INVALID");
    const size = parseInt(sizeText, 8), start = offset + 512;
    if (!Number.isSafeInteger(size) || start + size > tar.length)
      throw Error("TOOL_ARCHIVE_INVALID");
    const path = prefix ? `${prefix}/${name2}` : name2;
    if (path === "package/bin/opencodereview" || path === "package/bin/opencodereview.exe") {
      if (binary || ![0, 48].includes(header[156]) || size !== expectedBytes)
        throw Error("TOOL_ARCHIVE_INVALID");
      binary = tar.subarray(start, start + size);
    }
    offset = start + Math.ceil(size / 512) * 512;
  }
  if (!binary) throw Error("TOOL_ARCHIVE_INVALID");
  return binary;
}

// integrations/agents/ocr-toolchain.json
var ocr_toolchain_default = {
  schemaVersion: 1,
  name: "open-code-review",
  version: "1.13.1",
  mode: "delegate",
  sourceCommit: "8eb83340a487b1150af00701b94f01af97e4b4d6",
  source: "https://github.com/alibaba/open-code-review/tree/8eb83340a487b1150af00701b94f01af97e4b4d6",
  release: "https://github.com/alibaba/open-code-review/releases/tag/v1.13.1",
  checksums: {
    url: "https://github.com/alibaba/open-code-review/releases/download/v1.13.1/sha256sum.txt",
    sha256: "0df2ece87aa8753826007a07dd5edb58617eb09847cacdde306d5cfc0dbc63aa"
  },
  license: {
    spdx: "Apache-2.0",
    path: "OCR-LICENSE",
    url: "https://raw.githubusercontent.com/alibaba/open-code-review/8eb83340a487b1150af00701b94f01af97e4b4d6/LICENSE",
    sha256: "1945665fdb6968a66ea29438ddee0aee23035365c862e5c4a75b62b303340acf"
  },
  platforms: {
    "darwin-x64": {
      asset: "opencodereview-darwin-amd64",
      url: "https://github.com/alibaba/open-code-review/releases/download/v1.13.1/opencodereview-darwin-amd64",
      bytes: 58241744,
      sha256: "e6542cf650c395d817a8e9d9e3fdcf15f3bad87a19e1e4d7a1fccbfddbba8050",
      preparation: "supported",
      hostVerification: "pending-real-macos-x64"
    },
    "darwin-arm64": {
      asset: "opencodereview-darwin-arm64",
      url: "https://github.com/alibaba/open-code-review/releases/download/v1.13.1/opencodereview-darwin-arm64",
      bytes: 55249426,
      sha256: "0813c8d41309e00018c28c94a6979280dfb53fae805cc927df0f530941d378b5",
      preparation: "supported",
      hostVerification: "pending-real-macos-arm64"
    },
    "linux-x64": {
      asset: "opencodereview-linux-amd64",
      url: "https://github.com/alibaba/open-code-review/releases/download/v1.13.1/opencodereview-linux-amd64",
      bytes: 56488098,
      sha256: "3a8248b959177814fc38a1a6bb87742985103e839bfe4582d97ae30d969dd913",
      preparation: "not-validated"
    },
    "linux-arm64": {
      asset: "opencodereview-linux-arm64",
      url: "https://github.com/alibaba/open-code-review/releases/download/v1.13.1/opencodereview-linux-arm64",
      bytes: 53149858,
      sha256: "9a847ffd8afc1b427dc7597c5804ea89d2173250d7ff4bdc58fd55cc315df35b",
      preparation: "not-validated"
    },
    "win32-x64": {
      asset: "opencodereview-windows-amd64.exe",
      url: "https://github.com/alibaba/open-code-review/releases/download/v1.13.1/opencodereview-windows-amd64.exe",
      bytes: 57958912,
      sha256: "a9a2b2148bd983be42b8f8fc1cd433e9100b620014408481495bf86cd64ea3ec",
      preparation: "supported"
    },
    "win32-arm64": {
      asset: "opencodereview-windows-arm64.exe",
      url: "https://github.com/alibaba/open-code-review/releases/download/v1.13.1/opencodereview-windows-arm64.exe",
      bytes: 53882368,
      sha256: "0a4b06de9bab4b3944bd8b5a5a798740ad425fc6e08a2c7b1958ab5c0974578e",
      preparation: "not-validated"
    }
  }
};

// tools/v2/hosts/ocr-tool.mjs
var hash2 = (bytes2) => createHash7("sha256").update(bytes2).digest("hex");
var failure = (code, action, details = {}) => ({ status: "partial", code, action, ...details });
function preparationDefaults(env = process.env, settings = {}) {
  env = {
    ...env,
    ASAM_OCR_CACHE_ROOT: env.ASAM_OCR_CACHE_ROOT || settings.cacheRoot,
    ASAM_OCR_BINARY: env.ASAM_OCR_BINARY || settings.binary,
    ASAM_OCR_DOWNLOAD_TIMEOUT_MS: env.ASAM_OCR_DOWNLOAD_TIMEOUT_MS ?? settings.downloadTimeoutMs
  };
  const cacheSource = [
    "ASAM_OCR_CACHE_ROOT",
    "WORKBUDDY_CONFIG_DIR",
    "LOCALAPPDATA",
    "XDG_CACHE_HOME"
  ].find((name2) => env[name2]);
  for (const name2 of [cacheSource, "ASAM_OCR_BINARY"].filter(Boolean))
    if (env[name2] && (!isAbsolute12(env[name2]) || env[name2].includes("${")))
      throw Error(`INVALID_${name2}`);
  let cacheRoot = env.ASAM_OCR_CACHE_ROOT;
  if (!cacheRoot && env.WORKBUDDY_CONFIG_DIR)
    cacheRoot = join16(env.WORKBUDDY_CONFIG_DIR, "tools/open-code-review");
  if (!cacheRoot && env.LOCALAPPDATA)
    cacheRoot = join16(env.LOCALAPPDATA, "ASAMUI/tools/open-code-review");
  cacheRoot ||= join16(env.XDG_CACHE_HOME || join16(homedir7(), ".cache"), "asam-ui/open-code-review");
  const downloadTimeoutMs = env.ASAM_OCR_DOWNLOAD_TIMEOUT_MS === void 0 ? 6e5 : Number(env.ASAM_OCR_DOWNLOAD_TIMEOUT_MS);
  if (!Number.isInteger(downloadTimeoutMs) || downloadTimeoutMs < 1e3 || downloadTimeoutMs > 18e5)
    throw Error("INVALID_OCR_DOWNLOAD_TIMEOUT");
  return {
    cacheRoot,
    downloadTimeoutMs,
    candidates: [...env.ASAM_OCR_BINARY ? [env.ASAM_OCR_BINARY] : [], ...nativeCandidates()]
  };
}
function hostToolDefaults(host, env = process.env, settings = {}) {
  const clean = { ...settings };
  for (const [key, variable] of [
    ["binary", "ASAM_OCR_BINARY"],
    ["cacheRoot", "ASAM_OCR_CACHE_ROOT"]
  ]) {
    if (foreignDependency(env[variable], host, env))
      throw Error(
        "OCR_FOREIGN_APPLICATION: \u8BF7\u6539\u7528\u5F53\u524D\u5E73\u53F0\u6216\u7CFB\u7EDF\u5DE5\u5177\u76EE\u5F55\u4E2D\u7684 OCR\uFF0C\u4E0D\u80FD\u5F15\u7528\u5176\u4ED6\u5E94\u7528\u7684\u79C1\u6709\u76EE\u5F55\u3002"
      );
    if (foreignDependency(clean[key], host, env)) delete clean[key];
  }
  clean.cacheRoot ||= join16(
    host === "codex" ? env.CODEX_HOME || join16(homedir7(), ".codex") : env.WORKBUDDY_CONFIG_DIR || join16(homedir7(), ".workbuddy"),
    "tools/open-code-review"
  );
  const defaults = preparationDefaults(
    {
      ...env,
      WORKBUDDY_CONFIG_DIR: host === "workbuddy" ? env.WORKBUDDY_CONFIG_DIR : void 0
    },
    clean
  );
  if (foreignDependency(defaults.cacheRoot, host, env))
    throw Error("OCR_FOREIGN_APPLICATION: OCR \u7F13\u5B58\u4E0D\u80FD\u4F4D\u4E8E\u5176\u4ED6\u5E94\u7528\u7684\u79C1\u6709\u76EE\u5F55\u3002");
  defaults.candidates = defaults.candidates.filter((path) => !foreignDependency(path, host, env));
  defaults.preferMirror = true;
  return defaults;
}
function configuredDefaults() {
  const packagedRoot = resolve8(dirname10(fileURLToPath(import.meta.url)), "../../..");
  const codex = existsSync12(join16(packagedRoot, ".codex-plugin/plugin.json"));
  const root = process.env.ASAM_TOOLS_CONFIG_DIR || (codex ? process.env.CODEX_HOME || join16(homedir7(), ".codex") : process.env.WORKBUDDY_CONFIG_DIR || join16(homedir7(), ".workbuddy"));
  if (!isAbsolute12(root) || root.includes("${")) throw Error("INVALID_WORKBUDDY_CONFIG_DIR");
  const file2 = join16(root, "asam-ui-tools.json");
  noLinks2(file2);
  const settings = existsSync12(file2) ? JSON.parse(readFileSync12(file2, "utf8").replace(/^\uFEFF/, "")) : {};
  if (!settings || typeof settings !== "object" || Array.isArray(settings) || Object.keys(settings).some(
    (key) => !["cacheRoot", "binary", "downloadTimeoutMs"].includes(key)
  ))
    throw Error("INVALID_HOST_TOOL_SETTINGS");
  return hostToolDefaults(codex ? "codex" : "workbuddy", process.env, settings);
}
function nativeCandidates() {
  const root = dirname10(realpathSync6(process.execPath));
  const name2 = process.platform === "win32" ? "opencodereview.exe" : "opencodereview";
  return [
    join16(
      root,
      "node_modules/@alibaba-group/open-code-review/node_modules/@alibaba-group",
      `ocr-${process.platform}-${process.arch}`,
      "bin",
      name2
    )
  ];
}
function noLinks2(path) {
  if (!isAbsolute12(path)) throw Error("ABSOLUTE_PATH_REQUIRED");
  for (let current = resolve8(path); ; current = dirname10(current)) {
    try {
      if (lstatSync8(current).isSymbolicLink()) throw Error("SYMLINK_NOT_ALLOWED");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (current === dirname10(current)) break;
  }
}
function inspectTool(binary, descriptor, { signal } = {}) {
  if (signal?.aborted) return failure("CANCELLED", "\u4ECE\u539F\u4EFB\u52A1\u68C0\u67E5\u70B9\u6062\u590D\u51C6\u5907");
  try {
    noLinks2(binary);
    const stat = lstatSync8(binary);
    if (!stat.isFile() || stat.size !== descriptor.bytes || hash2(readFileSync12(binary)) !== descriptor.sha256)
      return failure("TOOL_HASH_MISMATCH", "\u4F7F\u7528\u5957\u4EF6\u56FA\u5B9A\u6765\u6E90\u51C6\u5907\u5339\u914D\u5DE5\u5177", { binary });
    const run2 = loggedCaptureSync(binary, ["--version"], {
      encoding: "utf8",
      timeout: 1e4,
      windowsHide: true,
      env: { ...process.env, OCR_NO_UPDATE: "1" }
    });
    if (run2.error || run2.status !== 0 || !new RegExp(`open-code-review v${ocr_toolchain_default.version.replaceAll(".", "\\.")} \\(`).test(
      run2.stdout
    ))
      return failure("TOOL_NOT_EXECUTABLE", "\u8BF7\u68C0\u67E5 OCR \u5DE5\u5177\u7684\u6267\u884C\u6743\u9650\uFF0C\u7136\u540E\u91CD\u8BD5\u3002", {
        binary
      });
    return { status: "pass", binary, version: ocr_toolchain_default.version, sha256: descriptor.sha256 };
  } catch (error) {
    return failure(
      error.code === "ENOENT" ? "TOOL_MISSING" : error.message,
      "\u4FDD\u7559\u73B0\u6709\u6587\u4EF6\u5E76\u68C0\u67E5\u660E\u786E\u6307\u5B9A\u7684\u5DE5\u5177\u8DEF\u5F84",
      { binary }
    );
  }
}
async function download(url, destination, descriptor, signal, timeoutMs, onProgress, archive = false) {
  const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
  onProgress({
    phase: "connecting",
    message: `\u6B63\u5728\u8FDE\u63A5${archive ? "\u56FD\u5185 npmmirror \u955C\u50CF" : "GitHub \u5B98\u65B9\u4E0B\u8F7D\u6E90"}\uFF0COCR \u539F\u751F\u6587\u4EF6 ${(descriptor.bytes / 1048576).toFixed(1)} MB\uFF1B\u7F51\u7EDC\u8D85\u65F6\u4E0A\u9650 ${Math.ceil(timeoutMs / 1e3)} \u79D2\u2026`,
    url,
    receivedBytes: 0,
    totalBytes: archive ? void 0 : descriptor.bytes
  });
  const response2 = await fetch(url, { signal: requestSignal, redirect: "follow" });
  if (!response2.ok || !response2.body)
    throw Object.assign(Error("TOOL_DOWNLOAD_HTTP"), { status: response2.status });
  const stage = createDownloadStage(archive ? "ocr-mirror" : "ocr-official", {
    downloads: dirname10(destination)
  });
  const target = join16(stage, archive ? "ocr-mirror.tgz" : "ocr.download");
  const binaryPath = join16(stage, "ocr.download");
  try {
    const fd = openSync6(target, "wx");
    const totalBytes = archive ? void 0 : descriptor.bytes;
    const digest = createHash7("sha256");
    let size = 0;
    let lastNotice = 0;
    let reportedBytes = 0;
    const reportBytes = () => {
      onProgress({
        phase: "downloading",
        message: "\u6B63\u5728\u4E0B\u8F7D OCR \u5DE5\u5177\u2026",
        url,
        receivedBytes: size,
        totalBytes
      });
      reportedBytes = size;
      lastNotice = Date.now();
    };
    try {
      reportBytes();
      for await (const chunk of response2.body) {
        requestSignal.throwIfAborted();
        size += chunk.length;
        if (size > descriptor.bytes + (archive ? 1048576 : 0))
          throw Error("TOOL_DOWNLOAD_SIZE");
        digest.update(chunk);
        let offset = 0;
        while (offset < chunk.length) offset += writeSync(fd, chunk, offset);
        if (Date.now() - lastNotice >= 1e3 || size === totalBytes) reportBytes();
      }
      if (size !== reportedBytes) reportBytes();
    } finally {
      closeSync6(fd);
    }
    if (archive) {
      onProgress({
        phase: "extracting",
        message: "\u56FD\u5185\u955C\u50CF\u4E0B\u8F7D\u5B8C\u6210\uFF0C\u6B63\u5728\u63D0\u53D6\u56FA\u5B9A OCR \u6587\u4EF6\u5E76\u6838\u5BF9 SHA256\u2026"
      });
      const compressed = readFileSync12(target);
      const binary = ocrArchive(compressed, descriptor.bytes);
      if (hash2(binary) !== descriptor.sha256) throw Error("TOOL_DOWNLOAD_HASH");
      retainVerifiedDownload(basename7(new URL(url).pathname), target, {
        downloads: dirname10(destination),
        sha256: digest.digest("hex"),
        bytes: compressed.length
      });
      writeFileSync9(binaryPath, binary, { flag: "wx", mode: 384 });
    } else {
      onProgress({
        phase: "verifying",
        message: "\u4E0B\u8F7D\u7ED3\u675F\uFF0C\u6B63\u5728\u6838\u5BF9 OCR \u6587\u4EF6\u5927\u5C0F\u548C SHA256\u2026",
        receivedBytes: size,
        totalBytes: descriptor.bytes
      });
      if (size !== descriptor.bytes || digest.digest("hex") !== descriptor.sha256)
        throw Error("TOOL_DOWNLOAD_HASH");
    }
    publishVerifiedDownload(binaryPath, destination, descriptor);
  } catch (error) {
    error.preserved = stage;
    throw error;
  }
  try {
    unlinkSync8(binaryPath);
    if (archive) unlinkSync8(target);
    rmdirSync3(stage);
  } catch {
  }
}
async function prepare({
  cacheRoot = configuredDefaults().cacheRoot,
  candidates = configuredDefaults().candidates,
  downloadTimeoutMs = configuredDefaults().downloadTimeoutMs,
  allowDownload = true,
  preferMirror = existsSync12(new URL("../../../.codex-plugin/plugin.json", import.meta.url)) || existsSync12(new URL("../../../.codebuddy-plugin/plugin.json", import.meta.url)),
  downloadRoot,
  onProgress = () => {
  },
  signal
} = {}) {
  if (typeof allowDownload !== "boolean" || typeof preferMirror !== "boolean" || typeof onProgress !== "function" || !Number.isInteger(downloadTimeoutMs) || downloadTimeoutMs < 1e3 || downloadTimeoutMs > 18e5 || !Array.isArray(candidates) || candidates.some((path) => typeof path !== "string" || !isAbsolute12(path)) || cacheRoot !== void 0 && (typeof cacheRoot !== "string" || !isAbsolute12(cacheRoot)))
    return failure("INVALID_PREPARATION_INPUT", "\u4F7F\u7528\u5957\u4EF6\u751F\u6210\u7684\u56FA\u5B9A\u5DE5\u5177\u51C6\u5907\u53C2\u6570");
  const platform = `${process.platform}-${process.arch}`;
  const descriptor = ocr_toolchain_default.platforms[platform];
  if (descriptor?.preparation !== "supported")
    return {
      status: "unsupported",
      code: "PLATFORM_NOT_VALIDATED",
      platform,
      action: "\u4F7F\u7528\u652F\u6301\u77E9\u9635\u4E2D\u5DF2\u9A8C\u8BC1\u7684\u5E73\u53F0"
    };
  if (signal?.aborted) return failure("CANCELLED", "\u4ECE\u539F\u4EFB\u52A1\u68C0\u67E5\u70B9\u6062\u590D\u51C6\u5907");
  const license = readFileSync12(
    new URL("../../../integrations/agents/OCR-LICENSE", import.meta.url)
  );
  if (hash2(license) !== ocr_toolchain_default.license.sha256)
    return failure("TOOL_LICENSE_MISMATCH", "\u6062\u590D\u56FA\u5B9A\u5957\u4EF6\u4E2D\u7684\u7B2C\u4E09\u65B9\u8BB8\u53EF");
  noLinks2(cacheRoot);
  const directory = join16(cacheRoot, `${ocr_toolchain_default.version}-${platform}`);
  const binary = join16(directory, descriptor.asset);
  const checked = [];
  onProgress({ phase: "checking-tool", message: "\u6B63\u5728\u68C0\u67E5\u5DF2\u6709 OCR \u5DE5\u5177\u53CA\u56FA\u5B9A\u7248\u672C\u6458\u8981\u2026" });
  for (const path of [binary, ...candidates]) {
    const result = inspectTool(path, descriptor, { signal });
    checked.push(result);
    if (result.status === "pass") {
      onProgress({ phase: "tool-ready", message: "\u5DF2\u627E\u5230\u5E76\u9A8C\u8BC1\u517C\u5BB9 OCR \u5DE5\u5177\uFF0C\u65E0\u9700\u4E0B\u8F7D\u3002" });
      return { ...result, disposition: "reused", checked };
    }
  }
  if (existsSync12(directory))
    return failure("TOOL_CACHE_CONFLICT", "\u4FDD\u7559\u8BE5\u76EE\u5F55\uFF0C\u6307\u5B9A\u65B0\u7684\u5957\u4EF6\u5DE5\u5177\u76EE\u5F55\u540E\u91CD\u8BD5", {
      directory,
      checked
    });
  if (!allowDownload)
    return failure(
      "TOOL_PREPARATION_UNAVAILABLE",
      "\u5141\u8BB8\u56FA\u5B9A\u6765\u6E90\u4E0B\u8F7D\uFF0C\u6216\u63D0\u4F9B\u5DF2\u6709\u540C\u7248\u672C\u539F\u751F\u5DE5\u5177",
      { checked }
    );
  mkdirSync8(cacheRoot, { recursive: true });
  const lock = join16(cacheRoot, `.prepare-${ocr_toolchain_default.version}-${platform}.lock`);
  let fd;
  try {
    fd = openSync6(lock, "wx");
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return failure(
      "TOOL_PREPARATION_BUSY",
      "\u7B49\u5F85\u5F53\u524D\u51C6\u5907\u7ED3\u675F\uFF1B\u4E2D\u65AD\u9057\u7559\u9501\u9700\u6838\u5F52\u5C5E\u540E\u4FDD\u7559\u5E76\u4F7F\u7528\u65B0\u76EE\u5F55",
      { lock }
    );
  }
  const stage = join16(cacheRoot, `.incoming-${randomUUID9()}`);
  let downloaded;
  try {
    writeSync(fd, JSON.stringify({ pid: process.pid, version: ocr_toolchain_default.version, stage }));
    const incoming = downloadFilePath(
      `ocr-${ocr_toolchain_default.version}-${platform}-${descriptor.asset}`,
      { downloads: downloadRoot, sha256: descriptor.sha256, bytes: descriptor.bytes }
    );
    downloaded = incoming;
    const packageName2 = `ocr-${process.platform}-${process.arch}`;
    const mirror = `https://registry.npmmirror.com/@alibaba-group/${packageName2}/-/${packageName2}-${ocr_toolchain_default.version}.tgz`;
    if (existsSync12(incoming)) {
      onProgress({
        phase: "tool-ready",
        message: "\u5DF2\u627E\u5230\u6458\u8981\u5339\u914D\u7684\u4E0B\u8F7D\u6587\u4EF6\uFF0C\u65E0\u9700\u91CD\u590D\u4E0B\u8F7D\u3002"
      });
    } else if (preferMirror) {
      try {
        await download(
          mirror,
          incoming,
          descriptor,
          signal,
          downloadTimeoutMs,
          onProgress,
          true
        );
      } catch (error) {
        if (signal?.aborted) throw error;
        onProgress({
          phase: "source-fallback",
          message: `\u56FD\u5185\u955C\u50CF\u672A\u5B8C\u6210\uFF08${error.cause?.code || error.message}\uFF09\uFF0C\u6B63\u5728\u5207\u6362 GitHub \u5B98\u65B9\u6E90\u2026`
        });
        try {
          await download(
            descriptor.url,
            incoming,
            descriptor,
            signal,
            downloadTimeoutMs,
            onProgress
          );
        } catch (fallback) {
          fallback.mirrorFailure = {
            url: mirror,
            message: error.message,
            code: error.cause?.code || error.code,
            preserved: error.preserved
          };
          throw fallback;
        }
      }
    } else
      await download(
        descriptor.url,
        incoming,
        descriptor,
        signal,
        downloadTimeoutMs,
        onProgress
      );
    chmodSync(incoming, 493);
    onProgress({ phase: "tool-probe", message: "\u6458\u8981\u6821\u9A8C\u901A\u8FC7\uFF0C\u6B63\u5728\u9A8C\u8BC1 OCR \u662F\u5426\u53EF\u4EE5\u8FD0\u884C\u2026" });
    const result = inspectTool(incoming, descriptor, { signal });
    if (result.status !== "pass") return { ...result, preserved: incoming, checked };
    mkdirSync8(stage);
    const deployed = join16(stage, descriptor.asset);
    copyFileSync3(incoming, deployed);
    if (hash2(readFileSync12(deployed)) !== descriptor.sha256) throw Error("TOOL_DOWNLOAD_HASH");
    chmodSync(deployed, 493);
    writeFileSync9(join16(stage, "LICENSE"), license, { flag: "wx" });
    if (existsSync12(directory)) throw Error("TOOL_CACHE_CONFLICT");
    renameSync7(stage, directory);
    onProgress({ phase: "tool-ready", message: "OCR \u5DE5\u5177\u4E0B\u8F7D\u3001\u6821\u9A8C\u4E0E\u8FD0\u884C\u68C0\u67E5\u5B8C\u6210\u3002" });
    return { ...result, binary, disposition: "prepared", checked, downloaded };
  } catch (error) {
    let code = error.message;
    if (error instanceof TypeError && error.message === "fetch failed")
      code = "TOOL_DOWNLOAD_NETWORK";
    if (error.name === "TimeoutError") code = "TOOL_DOWNLOAD_TIMEOUT";
    if (signal?.aborted) code = "CANCELLED";
    const describe = (value, depth = 0) => {
      if (!value || depth >= 3) return void 0;
      const detail = {
        name: value.name,
        message: value.message,
        code: value.code,
        status: value.status
      };
      if (value.cause) detail.cause = describe(value.cause, depth + 1);
      if (Array.isArray(value.errors))
        detail.errors = value.errors.slice(0, 4).map((item) => describe(item, depth + 1));
      return detail;
    };
    onProgress({ phase: "failed", message: `OCR \u5DE5\u5177\u51C6\u5907\u5931\u8D25\uFF0C\u539F\u56E0\u5DF2\u4FDD\u5B58\u5230\u65E5\u5FD7\uFF08${code}\uFF09\u3002` });
    return failure(
      code,
      "\u4FDD\u7559\u4E0B\u8F7D\u73B0\u573A\uFF1B\u53EF\u901A\u8FC7 ASAM_OCR_BINARY \u590D\u7528\u56FA\u5B9A\u7248\u672C\u5DE5\u5177\uFF0C\u6216\u914D\u7F6E ASAM_OCR_DOWNLOAD_TIMEOUT_MS \u540E\u91CD\u8BD5",
      {
        preserved: error.preserved ?? error.mirrorFailure?.preserved ?? (downloaded && existsSync12(downloaded) ? downloaded : downloaded ? dirname10(downloaded) : cacheRoot),
        checked,
        download: {
          url: descriptor.url,
          destination: downloaded,
          timeoutMs: downloadTimeoutMs,
          error: describe(error),
          ...error.mirrorFailure ? { mirrorFailure: error.mirrorFailure } : {}
        }
      }
    );
  } finally {
    closeSync6(fd);
    unlinkSync8(lock);
  }
}
async function prepareTool(options2 = {}) {
  if (!options2 || typeof options2 !== "object" || Array.isArray(options2) || options2.signal !== void 0 && !(options2.signal instanceof AbortSignal))
    return failure("INVALID_PREPARATION_INPUT", "\u4F7F\u7528\u5957\u4EF6\u751F\u6210\u7684\u56FA\u5B9A\u5DE5\u5177\u51C6\u5907\u53C2\u6570");
  try {
    return await prepare(options2);
  } catch (error) {
    return failure(
      error.code ?? error.message,
      "\u4FDD\u7559\u73B0\u6709\u6587\u4EF6\uFF0C\u6838\u5DE5\u5177\u76EE\u5F55\u6216\u6267\u884C\u6743\u9650\u540E\u4ECE\u539F\u4EFB\u52A1\u6062\u590D"
    );
  }
}
if (false) {
  const result = await prepareTool(
    process.argv[2] ? JSON.parse(readFileSync12(process.argv[2], "utf8")) : {}
  );
  console.log(JSON.stringify(result));
  process.exitCode = result.status === "pass" ? 0 : 1;
}

// tools/v2/hosts/installer-message.mjs
function installerDependencyMessage(error) {
  const code = String(error?.code || error?.message || error || "").split(":", 1)[0];
  switch (code) {
    case "GIT_REQUIRED_FOR_OCR":
    case "OCR_PROBE_REQUIRES_GIT":
      return "\u672A\u627E\u5230\u53EF\u7528\u7684 Git\u3002\u8BF7\u5B89\u88C5 Git \u6216\u5C06\u5DF2\u5B89\u88C5\u7684 Git \u52A0\u5165 PATH\uFF0C\u65B0\u5F00\u7EC8\u7AEF\u8FD0\u884C git --version \u786E\u8BA4\u540E\uFF0C\u518D\u91CD\u8BD5\u540C\u4E00\u6761\u5B89\u88C5\u547D\u4EE4\u3002";
    case "INSTALL_ARCHIVE_TAR_REQUIRED":
      return "\u672A\u627E\u5230\u53EF\u7528\u7684 tar\uFF0C\u65E0\u6CD5\u89E3\u5305\u3002\u8BF7\u6062\u590D\u7CFB\u7EDF\u81EA\u5E26\u7684 tar\uFF0C\u786E\u8BA4\u7EC8\u7AEF\u80FD\u8FD0\u884C tar --version \u540E\u91CD\u8BD5\u3002";
    case "ASAM_NODE22_REQUIRED":
    case "NODE_22_19_OR_LATER_REQUIRED":
      return "\u9700\u8981 Node.js 22.19 \u6216\u4EE5\u4E0A\u7684 22.x \u7248\u672C\u3002\u8BF7\u5B89\u88C5\u540E\u52A0\u5165 PATH\uFF0C\u65B0\u5F00\u7EC8\u7AEF\u518D\u91CD\u8BD5\u3002";
    case "HARNESS_LAUNCHER_REQUIRED":
      return "\u672A\u627E\u5230\u53EF\u7528\u7684 DeepSeek Harness \u539F\u751F dsh\u3002\u8BF7\u786E\u8BA4\u5DF2\u5B89\u88C5 Harness\uFF0C\u518D\u9009\u62E9\u5176\u81EA\u5E26\u7684 dsh\u3002";
    case "HARNESS_STORE_RECOVERY_NATIVE_PNPM_REQUIRED":
      return "DeepSeek Harness \u7F3A\u5C11\u81EA\u5E26\u7684 pnpm\u3002\u8BF7\u4FEE\u590D Harness \u5B89\u88C5\u540E\u91CD\u8BD5\u3002";
    case "TOOL_MISSING":
    case "TOOL_PREPARATION_UNAVAILABLE":
      return "\u672A\u627E\u5230\u6240\u9700\u7248\u672C\u7684 OCR \u5DE5\u5177\u3002\u8BF7\u5141\u8BB8\u5B89\u88C5\u5668\u4E0B\u8F7D\uFF0C\u6216\u6307\u5B9A\u5DF2\u6709\u7684\u56FA\u5B9A\u7248\u672C\u5DE5\u5177\u540E\u91CD\u8BD5\u3002";
    case "TOOL_NOT_EXECUTABLE":
      return "OCR \u5DE5\u5177\u65E0\u6CD5\u8FD0\u884C\u3002\u8BF7\u68C0\u67E5\u5DE5\u5177\u7684\u6267\u884C\u6743\u9650\uFF0C\u7136\u540E\u91CD\u8BD5\u3002";
  }
}
function installerReportMessage(report) {
  return report.message || installerDependencyMessage(report.ocrProbe?.code) || installerDependencyMessage(report.code) || installerDependencyMessage(report.ocr?.code) || report.ocr?.status === "partial" && report.ocr.action || report.ocrProbe?.status === "partial" && report.ocrProbe.action;
}
function installerMessage(error) {
  const detail = String(error?.code || error?.message || error);
  const code = detail.match(/^[A-Z][A-Z0-9_]+/)?.[0];
  const messages = [
    [
      /NODE_FOREIGN_APPLICATION/,
      "\u4E0D\u80FD\u4F7F\u7528\u5176\u4ED6\u5E94\u7528\u7684\u79C1\u6709 Node\uFF0C\u8BF7\u4F7F\u7528\u5F53\u524D\u5E73\u53F0\u81EA\u5E26 Node \u6216 PATH \u4E2D\u7684\u7CFB\u7EDF Node\u3002"
    ],
    [
      /NODE_22|NODE_RUNTIME/,
      "\u9700\u8981 Node.js 22.19 \u6216\u4EE5\u4E0A\u7684 22.x \u7248\u672C\uFF0C\u8BF7\u5B89\u88C5\u540E\u52A0\u5165 PATH\uFF0C\u518D\u91CD\u65B0\u8FD0\u884C\u3002"
    ],
    [
      /WORKBUDDY_NOT_INSTALLED|WORKBUDDY_APP_/,
      "\u672A\u627E\u5230\u6709\u6548\u7684 WorkBuddy \u5E94\u7528\uFF0C\u8BF7\u68C0\u67E5\u5B89\u88C5\u4F4D\u7F6E\u5E76\u5148\u767B\u5F55\u4E00\u6B21\u3002"
    ],
    [
      /WORKBUDDY_ACCOUNT_UNKNOWN|INVALID_ACCOUNT_SELECTION/,
      "\u8D26\u53F7\u9009\u62E9\u65E0\u6548\uFF0C\u8BF7\u91CD\u65B0\u8FD0\u884C\u5E76\u9009\u62E9\u5F53\u524D\u5DF2\u767B\u5F55\u7684\u8D26\u53F7\u3002"
    ],
    [/WORKBUDDY_ACCOUNT_REQUIRED/, "\u8BF7\u5148\u6253\u5F00 WorkBuddy \u5E76\u767B\u5F55\u4E00\u6B21\uFF0C\u5B8C\u5168\u9000\u51FA\u540E\u518D\u8FD0\u884C\u5B89\u88C5\u5668\u3002"],
    [/WORKBUDDY_ACCOUNT_SELECTION_REQUIRED/, "\u68C0\u6D4B\u5230\u591A\u4E2A\u8D26\u53F7\uFF0C\u8BF7\u91CD\u65B0\u8FD0\u884C\u5E76\u9009\u62E9\u5F53\u524D\u8D26\u53F7\u3002"],
    [/WORKBUDDY_RUNNING|WORKBUDDY_RESTARTED/, "\u8BF7\u5B8C\u5168\u9000\u51FA WorkBuddy\uFF08\u5305\u62EC\u6258\u76D8\uFF09\uFF0C\u7136\u540E\u91CD\u8BD5\u3002"],
    [
      /WORKBUDDY_CACHE_IN_USE/,
      "WorkBuddy \u4E13\u5BB6\u7F13\u5B58\u4ECD\u6709\u4F7F\u7528\u6807\u8BB0\u3002\u8BF7\u5B8C\u5168\u9000\u51FA\u5E94\u7528\u5E76\u91CD\u8BD5\uFF1B\u82E5\u65E5\u5FD7\u4E2D\u7684 PID \u5DF2\u4E0D\u5B58\u5728\u4E14\u6807\u8BB0\u4ECD\u4FDD\u7559\uFF0C\u8BF7\u4EA4\u7531\u7EF4\u62A4\u4EBA\u5458\u6838\u5BF9\u5BBF\u4E3B\u6062\u590D\u6D41\u7A0B\u3002"
    ],
    [/PROCESS_CHECK_FAILED/, "\u65E0\u6CD5\u786E\u8BA4\u5E94\u7528\u662F\u5426\u5DF2\u9000\u51FA\uFF0C\u8BF7\u68C0\u67E5\u8FDB\u7A0B\u72B6\u6001\u540E\u91CD\u8BD5\u3002"],
    [
      /CODEX_CONFIG_INCOMPATIBLE/,
      "\u5F53\u524D Codex CLI \u65E0\u6CD5\u8BFB\u53D6\u73B0\u6709 config.toml\uFF0C\u8BF7\u6838\u5BF9 CLI \u4E0E\u684C\u9762\u7248\u672C\u53CA\u4E0B\u65B9\u914D\u7F6E\u9519\u8BEF\u4F4D\u7F6E\u3002\u5B89\u88C5\u5668\u672A\u4FEE\u6539\u8BE5\u914D\u7F6E\u3002"
    ],
    [
      /CODEX_CLI_REQUIRED|CODEX_CLI_RESPONSE_UNSUPPORTED/,
      "\u672A\u627E\u5230\u652F\u6301\u63D2\u4EF6\u5B89\u88C5\u547D\u4EE4\u7684 Codex CLI\uFF0C\u8BF7\u68C0\u67E5 Codex \u5B89\u88C5\u53CA\u7248\u672C\u3002"
    ],
    [/CODEX_NATIVE_FAILED/, "Codex \u539F\u751F\u547D\u4EE4\u6267\u884C\u5931\u8D25\uFF0C\u8BF7\u67E5\u770B\u4E0B\u65B9\u8BCA\u65AD\u3002"],
    [
      /MODIFIED_CONTENT|MANAGED_SOURCE_CHANGED|INSTALLED_SOURCE_CONFLICT/,
      "\u68C0\u6D4B\u5230\u5DF2\u5B89\u88C5\u6587\u4EF6\u88AB\u4FEE\u6539\uFF0C\u5DF2\u505C\u6B62\u64CD\u4F5C\u5E76\u4FDD\u7559\u539F\u4EF6\uFF0C\u8BF7\u5148\u6838\u5BF9\u4FEE\u6539\u3002"
    ],
    [
      /CONFLICT|UNMANAGED_INSTALLATION|MULTIPLE_INSTALLATIONS/,
      "\u68C0\u6D4B\u5230\u73B0\u6709\u5B89\u88C5\u6216\u914D\u7F6E\u51B2\u7A81\uFF0C\u5DF2\u4FDD\u7559\u539F\u4EF6\uFF0C\u8BF7\u5148\u6838\u5BF9\u5F52\u5C5E\u3002"
    ],
    [
      /STATE_INVALID|PLUGIN_IDENTITY|PACKAGE_REQUIRED|MISMATCH|INCOMPLETE|OUTPUT_EXISTS/,
      "\u5B89\u88C5\u5305\u6216\u5B89\u88C5\u8BB0\u5F55\u6821\u9A8C\u672A\u901A\u8FC7\uFF0C\u8BF7\u4FDD\u7559\u73B0\u573A\u5E76\u4F7F\u7528\u5B8C\u6574\u3001\u5339\u914D\u7684\u5B89\u88C5\u5305\u3002"
    ],
    [
      /SYMLINK|ABSOLUTE_PATH|INDEPENDENT_BACKUP|INVALID_/,
      "\u8DEF\u5F84\u6216\u53C2\u6570\u65E0\u6548\uFF0C\u8BF7\u68C0\u67E5\u7EDD\u5BF9\u8DEF\u5F84\u3001\u94FE\u63A5\u548C\u5B89\u88C5\u53C2\u6570\u3002"
    ],
    [/DISK_SPACE/, "\u5B89\u88C5\u76EE\u5F55\u5269\u4F59\u7A7A\u95F4\u4E0D\u8DB3\uFF0C\u8BF7\u91CA\u653E\u7A7A\u95F4\u540E\u91CD\u8BD5\u3002"],
    [
      /PREVIOUS_INSTALLATION|BUSY|EEXIST/,
      "\u68C0\u6D4B\u5230\u672A\u7ED3\u675F\u7684\u5B89\u88C5\u73B0\u573A\u6216\u6B63\u5728\u6267\u884C\u7684\u4EFB\u52A1\uFF0C\u8BF7\u4FDD\u7559\u65E5\u5FD7\u5E76\u6838\u5BF9\u540E\u91CD\u8BD5\u3002"
    ],
    [/CHANGED/, "\u64CD\u4F5C\u671F\u95F4\u6587\u4EF6\u6216\u914D\u7F6E\u53D1\u751F\u53D8\u5316\uFF0C\u5DF2\u505C\u6B62\u64CD\u4F5C\uFF0C\u8BF7\u6838\u5BF9\u540E\u91CD\u8BD5\u3002"],
    [/OCR_|TOOL_/, "OCR \u5DE5\u5177\u51C6\u5907\u6216\u89C4\u5219\u81EA\u68C0\u672A\u901A\u8FC7\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\u3001\u5DE5\u5177\u8DEF\u5F84\u53CA\u65E5\u5FD7\u540E\u91CD\u8BD5\u3002"],
    [/EACCES|EPERM/, "\u6CA1\u6709\u8BBF\u95EE\u6240\u9700\u6587\u4EF6\u7684\u6743\u9650\uFF0C\u8BF7\u68C0\u67E5\u76EE\u5F55\u6743\u9650\u540E\u91CD\u8BD5\u3002"]
  ];
  const message = installerDependencyMessage(error) || messages.find(([pattern2]) => pattern2.test(detail))?.[1] || "\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u5DF2\u4FDD\u7559\u73B0\u573A\uFF0C\u8BF7\u67E5\u770B\u65E5\u5FD7\u4E2D\u7684\u5177\u4F53\u539F\u56E0\u540E\u91CD\u8BD5\u3002";
  return `${message}${code ? `\uFF08${code}\uFF09` : ""}
\u539F\u59CB\u8BCA\u65AD\uFF1A${detail}`;
}

// tools/v2/hosts/installer-progress.mjs
import { writeFileSync as writeFileSync10, renameSync as renameSync8, existsSync as existsSync13, unlinkSync as unlinkSync9 } from "node:fs";
import { randomUUID as randomUUID10 } from "node:crypto";
import { channel as channel2 } from "node:diagnostics_channel";
var installerProgressEvents = channel2("asam-ui.installer.progress");
var settledPhases = /* @__PURE__ */ new Set(["complete", "failed", "reused", "tool-ready"]);
var maxPendingOutputBytes = 64 * 1024;
function formatInstallerElapsed(milliseconds) {
  return milliseconds < 1e3 ? `${Math.floor(milliseconds)}ms` : `${(Math.floor((milliseconds + 50) / 100) / 10).toFixed(1)}s`;
}
function installerProgress({
  report = {},
  file: file2,
  stream = process.stderr,
  intervalMs = 3e3
}) {
  const relay = file2 && installerProgressEvents.hasSubscribers;
  let started, timer;
  let closed = false, tick = 0, row = false;
  const openOutputLines = /* @__PURE__ */ new Set();
  const pendingOutput = /* @__PURE__ */ new Map();
  const deferredLines = [];
  const elapsedAt = (at) => Math.max(0, at - started);
  const clearRow = () => {
    if (row) stream.write("\r\x1B[2K");
    row = false;
  };
  const writeStatus = (line) => {
    if (openOutputLines.size) deferredLines.push(line);
    else {
      clearRow();
      stream.write(line + "\n");
    }
  };
  const flushStatus = () => {
    for (const line of deferredLines.splice(0)) stream.write(line + "\n");
  };
  const persist = () => {
    if (!file2) return;
    assertNoLinks(file2);
    const incoming = `${file2}.progress-${randomUUID10()}`;
    writeFileSync10(incoming, JSON.stringify(report, null, "	") + "\n", {
      flag: "wx",
      mode: 384
    });
    try {
      renameSync8(incoming, file2);
    } finally {
      if (existsSync13(incoming)) unlinkSync9(incoming);
    }
  };
  const render = (at, { heartbeat = false, final = false } = {}) => {
    const event = report.progress;
    if (!event) return;
    const active2 = !settledPhases.has(event.phase);
    const elapsed = active2 ? `\uFF08${final ? "\u8017\u65F6" : "\u5DF2\u7528\u65F6"} ${formatInstallerElapsed(elapsedAt(at))}\uFF09` : "";
    let bytes2 = "";
    if (event.phase !== "connecting" && Number.isFinite(event.receivedBytes)) {
      bytes2 = `\uFF08\u5DF2\u4E0B\u8F7D ${event.receivedBytes.toLocaleString("zh-CN")} \u5B57\u8282\uFF09`;
      if (event.totalBytes > 0)
        bytes2 = ` ${Math.min(100, Math.floor(event.receivedBytes * 100 / event.totalBytes))}%\uFF08${event.receivedBytes.toLocaleString("zh-CN")} / ${event.totalBytes.toLocaleString("zh-CN")} \u5B57\u8282\uFF09`;
    }
    const line = `${heartbeat ? ["|", "/", "-", "\\"][tick++ % 4] + " " : ""}${event.message}${bytes2}${elapsed}`;
    if (openOutputLines.size) {
      if (final || !active2) writeStatus(line);
      return;
    }
    clearRow();
    const activeRow = stream.isTTY && active2 && !final;
    stream.write(line + (activeRow ? "" : "\n"));
    row = Boolean(activeRow);
  };
  const refresh = () => {
    try {
      const now = Date.now();
      report.progress.elapsedSeconds = Math.floor(elapsedAt(now) / 1e3);
      report.updatedAt = new Date(now).toISOString();
      persist();
      if (!relay) render(now, { heartbeat: true });
    } catch (error) {
      writeStatus(`\u8FDB\u5EA6\u65E5\u5FD7\u66F4\u65B0\u5931\u8D25\uFF0C\u8BF7\u4FDD\u7559\u73B0\u573A\uFF1A${error.code || error.message}`);
      clearInterval(timer);
    }
  };
  const finish = (at) => {
    clearInterval(timer);
    if (!report.progress || settledPhases.has(report.progress.phase)) return;
    report.progress.elapsedSeconds = Math.floor(elapsedAt(at) / 1e3);
    if (!relay) render(at, { final: true });
  };
  const update = (event) => {
    if (closed) return;
    const now = Date.now();
    const time = new Date(now).toISOString();
    if (report.progress?.phase !== event.phase) {
      finish(event.startedAt ?? now);
      started = event.startedAt ?? now;
      if (!settledPhases.has(event.phase)) {
        timer = setInterval(refresh, intervalMs);
        timer.unref();
      }
      report.stages ||= [];
      report.stages.push({
        phase: event.phase,
        message: event.message,
        startedAt: new Date(started).toISOString()
      });
    }
    report.progress = {
      ...event,
      updatedAt: time,
      elapsedSeconds: Math.floor(elapsedAt(now) / 1e3)
    };
    report.updatedAt = time;
    persist();
    if (relay) installerProgressEvents.publish({ ...event, startedAt: started });
    else if (stream.isTTY || settledPhases.has(event.phase)) render(now);
  };
  const writeOutput = (output, chunk) => {
    if (!stream.isTTY || !output.isTTY || !chunk.length) {
      output.write(chunk);
      return;
    }
    const lastNewline = chunk.lastIndexOf(10);
    let pending = pendingOutput.get(output);
    if (lastNewline >= 0) {
      clearRow();
      if (pending) output.write(Buffer.concat(pending.chunks, pending.bytes));
      output.write(chunk.subarray(0, lastNewline + 1));
      openOutputLines.delete(output);
      pendingOutput.delete(output);
      pending = void 0;
    }
    const tail = chunk.subarray(lastNewline + 1);
    if (tail.length) {
      pending ??= { chunks: [], bytes: 0 };
      if (!openOutputLines.has(output) && pending.bytes + tail.length <= maxPendingOutputBytes) {
        pending.chunks.push(Buffer.from(tail));
        pending.bytes += tail.length;
        pendingOutput.set(output, pending);
      } else {
        clearRow();
        if (pending.bytes) output.write(Buffer.concat(pending.chunks, pending.bytes));
        output.write(tail);
        pendingOutput.delete(output);
        openOutputLines.add(output);
      }
    }
    if (lastNewline >= 0 && !openOutputLines.size) {
      flushStatus();
      if (report.progress && !settledPhases.has(report.progress.phase)) render(Date.now());
    }
  };
  const endOutputLine = () => {
    if (openOutputLines.size) stream.write("\n");
    openOutputLines.clear();
    for (const [output, pending] of pendingOutput) {
      clearRow();
      output.write(Buffer.concat(pending.chunks, pending.bytes));
      output.write("\n");
    }
    pendingOutput.clear();
    flushStatus();
  };
  return {
    update,
    writeOutput,
    writeStatus,
    endOutputLine,
    clear(at = Date.now()) {
      finish(at);
      delete report.progress;
    },
    close() {
      if (closed) return;
      closed = true;
      const now = Date.now();
      endOutputLine();
      finish(now);
      if (relay && report.progress) installerProgressEvents.publish({ endedAt: now });
      persist();
    }
  };
}

// tools/v2/hosts/installer-probes.mjs
import { execFile, spawn as spawn2, spawnSync as spawnSync7 } from "node:child_process";
import { mkdirSync as mkdirSync9 } from "node:fs";
import { join as join17 } from "node:path";
import { homedir as homedir8 } from "node:os";
var windowsOcrJob = String.raw`
$ErrorActionPreference = 'Stop'
$job = [IntPtr]::Zero
$joined = $false
try {
    # Define the imports in memory. Starting a compiler before joining the job
    # would itself create an unmanaged child during cancellation.
    $assembly = [AppDomain]::CurrentDomain.DefineDynamicAssembly(
        [Reflection.AssemblyName]::new('AsamOcrJob'), 'Run')
    $type = $assembly.DefineDynamicModule('Native').DefineType('AsamOcrJob.Native', 'Public')
    function Add-Native([string]$name, [type]$result, [type[]]$parameters) {
        $method = $type.DefinePInvokeMethod($name, 'kernel32.dll',
            'Public,Static,PinvokeImpl', 'Standard', $result, $parameters, 'Winapi', 'Unicode')
        $method.SetImplementationFlags($method.GetMethodImplementationFlags() -bor
            [Reflection.MethodImplAttributes]::PreserveSig)
    }
    Add-Native 'CreateJobObjectW' ([IntPtr]) @([IntPtr], [IntPtr])
    Add-Native 'SetInformationJobObject' ([bool]) @([IntPtr], [int], [IntPtr], [uint32])
    Add-Native 'AssignProcessToJobObject' ([bool]) @([IntPtr], [IntPtr])
    Add-Native 'QueryInformationJobObject' ([bool]) @([IntPtr], [int], [IntPtr], [uint32], [IntPtr])
    Add-Native 'CloseHandle' ([bool]) @([IntPtr])
    $native = $type.CreateType()
    $job = $native::CreateJobObjectW([IntPtr]::Zero, [IntPtr]::Zero)
    if ($job -eq [IntPtr]::Zero) { throw 'OCR_JOB_CREATE_FAILED' }

    # JOBOBJECT_EXTENDED_LIMIT_INFORMATION: LimitFlags is a DWORD at offset 16.
    $size = if ([IntPtr]::Size -eq 8) { 144 } else { 112 }
    $limits = [byte[]]::new($size)
    [BitConverter]::GetBytes([uint32]0x2000).CopyTo($limits, 16) # KILL_ON_JOB_CLOSE
    $buffer = [Runtime.InteropServices.Marshal]::AllocHGlobal($size)
    try {
        [Runtime.InteropServices.Marshal]::Copy($limits, 0, $buffer, $size)
        if (-not $native::SetInformationJobObject($job, 9, $buffer, $size)) {
            throw 'OCR_JOB_LIMIT_FAILED'
        }
        $self = [Diagnostics.Process]::GetCurrentProcess()
        $joined = $native::AssignProcessToJobObject($job, $self.Handle)
        $self.Dispose()
        if (-not $joined) { throw 'OCR_JOB_ASSIGN_FAILED' }

        $start = [Diagnostics.ProcessStartInfo]::new(
            $env:ASAM_OCR_JOB_COMMAND, $env:ASAM_OCR_JOB_ARGUMENTS)
        $start.UseShellExecute = $false
        $start.CreateNoWindow = $true
        $start.RedirectStandardInput = $true
        $process = [Diagnostics.Process]::Start($start)
        try {
            $process.StandardInput.Close()
            $process.WaitForExit()
            $exitCode = $process.ExitCode
        } finally { $process.Dispose() }
        do {
            # JOBOBJECT_BASIC_ACCOUNTING_INFORMATION: ActiveProcesses at offset 40.
            if (-not $native::QueryInformationJobObject($job, 1, $buffer, 48, [IntPtr]::Zero)) {
                throw 'OCR_JOB_QUERY_FAILED'
            }
            $active = [Runtime.InteropServices.Marshal]::ReadInt32($buffer, 40)
            if ($active -gt 1) { [Threading.Thread]::Sleep(25) }
        } while ($active -gt 1)
    } finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($buffer) }
    exit $exitCode
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
} finally {
    # Once joined, only process exit may close this handle, including on cancellation.
    if (-not $joined -and $job -ne [IntPtr]::Zero) { $null = $native::CloseHandle($job) }
}
`;
function quoteWindowsArgument(value) {
  return '"' + value.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, "$&$&") + '"';
}
function stopProbe(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    const taskkill = join17(process.env.SystemRoot || "C:/Windows", "System32/taskkill.exe");
    const stopped = spawnSync7(taskkill, ["/PID", String(child.pid), "/T", "/F"], {
      windowsHide: true,
      timeout: 3e3
    });
    if (stopped.status === 0) return;
  }
  child.kill();
}
function expectedExpertMcpTools(source, { validation = true } = {}) {
  const names = [
    "list_components",
    "get_component_api",
    "get_component_example",
    "get_guide",
    "agent_discover",
    "agent_read",
    "agent_inspect",
    "agent_diagnose",
    "agent_migration"
  ];
  const manifest = source && json2(join17(source, "bundle/manifest.json"));
  if (manifest?.packages?.["@asam-ui/pro"]) names.push("get_pro_api");
  if (manifest?.discoverySHA256) names.push("discover_docs", "get_docs", "get_type_dictionary");
  if (validation) names.push("agent_validation_plan");
  return names;
}
async function probeMcp(server, { source, cwd = homedir8(), timeoutMs = 15e3, signal } = {}) {
  signal?.throwIfAborted();
  const expected = expectedExpertMcpTools(source);
  const paired = source && json2(join17(source, "bundle/manifest.json")).versions;
  const binding = ["3.0.0", "3.1.1"].includes(paired?.tool) ? { version: paired.ui, proVersion: paired.pro } : {};
  const finishLog = nativeLog(server.command, server.args);
  const child = spawn2(server.command, server.args, {
    cwd,
    env: { ...process.env, ...server.env },
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"]
  });
  let captured = "";
  const closed = new Promise((resolve14) => child.once("close", resolve14));
  const pending = /* @__PURE__ */ new Map();
  let sequence = 0, buffer = "", stderr = "", outputBytes = 0;
  const fail = (error) => {
    for (const item of pending.values()) {
      clearTimeout(item.timer);
      item.reject(error);
    }
    pending.clear();
  };
  let nativeError;
  child.on("error", (error) => {
    nativeError = error;
    fail(error);
  });
  child.on("exit", () => fail(Error("MCP_PROCESS_EXITED")));
  child.stdin.on("error", fail);
  child.stderr.on("data", (bytes2) => {
    stderr = (stderr + bytes2).slice(-32768);
  });
  child.stdout.on("data", (bytes2) => {
    outputBytes += bytes2.length;
    if (outputBytes <= 1024 * 1024) captured += bytes2;
    if (outputBytes > 1024 * 1024) {
      fail(Error("MCP_OUTPUT_LIMIT"));
      child.kill();
      return;
    }
    buffer += bytes2;
    for (let end; (end = buffer.indexOf("\n")) >= 0; ) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (!line.trim()) continue;
      try {
        const message = JSON.parse(line), item = pending.get(message.id);
        if (!item) continue;
        pending.delete(message.id);
        clearTimeout(item.timer);
        if (message.error) item.reject(Error(`MCP_RPC_${message.error.code}`));
        else item.resolve(message.result);
      } catch {
        fail(Error("MCP_INVALID_JSON"));
      }
    }
  });
  const request = (method, params) => new Promise((resolveResult, reject) => {
    signal?.throwIfAborted();
    const id3 = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id3);
      reject(Error("MCP_PROBE_TIMEOUT"));
    }, timeoutMs);
    pending.set(id3, { resolve: resolveResult, reject, timer });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: id3, method, params }) + "\n");
  });
  const abort = () => fail(signal.reason);
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const identity = await request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "asam-ui-installer", version: "1" }
    });
    if (binding.version && identity.serverInfo?.version !== paired.tool)
      throw Error("MCP_SERVER_VERSION_MISMATCH");
    signal?.throwIfAborted();
    child.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n"
    );
    const listed = await request("tools/list", {});
    const names = listed.tools?.map((tool) => tool.name) || [];
    if (names.length !== expected.length || expected.some((name2) => !names.includes(name2)))
      throw Error("MCP_TOOL_SET_MISMATCH");
    for (const [name2, args] of [
      ["agent_discover", { query: "\u6309\u94AE", limit: 1 }],
      ["agent_read", { id: "ui.button", section: "recipe" }]
    ]) {
      const result = await request("tools/call", { name: name2, arguments: { ...args, ...binding } });
      const response2 = JSON.parse(result.content?.[0]?.text || "{}");
      if (binding.version && ["ui", "pro", "tool"].some((key) => response2.versions?.[key] !== paired[key]))
        throw Error("MCP_RESPONSE_VERSION_MISMATCH");
      if (result.isError || response2.status !== "pass")
        throw Error("MCP_TOOL_CALL_FAILED");
    }
    signal?.throwIfAborted();
    return { status: "pass", tools: names, discover: "pass", read: "pass", stderr };
  } finally {
    signal?.removeEventListener("abort", abort);
    fail(Error("MCP_PROBE_CLOSED"));
    child.stdin.end();
    if (signal?.aborted) stopProbe(child);
    else if (child.exitCode === null) child.kill();
    let timer;
    try {
      await Promise.race([
        closed,
        new Promise((resolve14) => {
          timer = setTimeout(resolve14, 3e3);
        })
      ]);
    } finally {
      clearTimeout(timer);
      finishLog({
        status: child.exitCode,
        signal: child.signalCode,
        stdout: captured,
        stderr,
        error: signal?.aborted ? signal.reason : nativeError,
        stopRequested: true
      });
    }
  }
}
function runOcrCommand(command, args, cwd, signal) {
  signal?.throwIfAborted();
  const finishLog = nativeLog(command, args);
  const supervised = process.platform === "win32";
  const executable = supervised ? join17(
    process.env.SystemRoot || "C:/Windows",
    "System32/WindowsPowerShell/v1.0/powershell.exe"
  ) : command;
  const argv = supervised ? [
    "-NoProfile",
    "-NonInteractive",
    "-EncodedCommand",
    Buffer.from(windowsOcrJob, "utf16le").toString("base64")
  ] : args;
  const env = { ...process.env, OCR_NO_UPDATE: "1" };
  if (supervised) {
    env.ASAM_OCR_JOB_COMMAND = command;
    env.ASAM_OCR_JOB_ARGUMENTS = args.map(quoteWindowsArgument).join(" ");
  }
  return new Promise((resolve14) => {
    let stopReason;
    const stop = (reason) => {
      if (stopReason || child.exitCode !== null || child.signalCode !== null) return;
      stopReason = reason;
      child.kill();
    };
    const abort = () => stop(signal.reason);
    const child = execFile(
      executable,
      argv,
      {
        cwd,
        encoding: "utf8",
        maxBuffer: 1024 * 1024,
        windowsHide: true,
        env
      },
      (error, stdout, stderr) => {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abort);
        const result = {
          status: child.exitCode,
          signal: child.signalCode,
          stdout,
          stderr,
          error: stopReason ?? (child.exitCode === null ? error : void 0),
          stopRequested: Boolean(stopReason)
        };
        finishLog(result);
        resolve14(result);
      }
    );
    const timeout = setTimeout(
      () => stop(Object.assign(Error("OCR_NATIVE_TIMEOUT: ETIMEDOUT"), { code: "ETIMEDOUT" })),
      3e4
    );
    child.stdin?.end();
    signal?.addEventListener("abort", abort, { once: true });
  });
}
async function ocrProbe(binary, output, onProgress, { signal } = {}) {
  signal?.throwIfAborted();
  const project = join17(output, "ocr-project");
  mkdirSync9(project, { recursive: true });
  write2(join17(project, "probe.mjs"), "export const value = 1;\n");
  const git = await runOcrCommand(
    "git",
    ["-c", "init.templateDir=", "init", "-q"],
    project,
    signal
  );
  signal?.throwIfAborted();
  if (git.error || git.status !== 0)
    return {
      status: "partial",
      code: "OCR_PROBE_REQUIRES_GIT",
      action: "\u5B89\u88C5\u6216\u542F\u7528 Git \u540E\u91CD\u65B0\u53CC\u51FB\u540C\u4E00\u5165\u53E3"
    };
  if (process.platform === "win32") {
    const config = await runOcrCommand(
      "git",
      ["config", "--file", join17(project, ".git", "config"), "core.fsmonitor", "false"],
      project,
      signal
    );
    signal?.throwIfAborted();
    if (config.error || config.status !== 0)
      return {
        status: "partial",
        code: "OCR_PROBE_GIT_CONFIG_FAILED",
        action: "\u6838\u5BF9\u65E5\u5FD7\u4E2D\u7684 Git \u914D\u7F6E\u547D\u4EE4\u548C\u4E34\u65F6\u4ED3\u5E93\u5199\u5165\u6743\u9650\u540E\u91CD\u8BD5"
      };
  }
  for (const [name2, args] of [
    ["preview", ["delegate", "preview", "--format", "json", "--repo", project]],
    ["rules", ["delegate", "rule", "--format", "json", "--repo", project, "probe.mjs"]]
  ]) {
    signal?.throwIfAborted();
    onProgress?.({
      phase: `ocr-probe-${name2}`,
      message: name2 === "preview" ? "\u6B63\u5728\u6267\u884C OCR \u9009\u6587\u4EF6\u81EA\u68C0\u2026" : "\u6B63\u5728\u6267\u884C OCR \u89C4\u5219\u89E3\u6790\u81EA\u68C0\u2026"
    });
    const result = await runOcrCommand(binary, args, project, signal);
    write2(join17(output, `ocr-${name2}.json`), result.stdout || "{}");
    signal?.throwIfAborted();
    if (result.error || result.status !== 0)
      return {
        status: "partial",
        code: "OCR_RULE_PROBE_FAILED",
        action: "\u6838\u5BF9\u5B89\u88C5\u65E5\u5FD7\u548C Git\uFF0C\u91CD\u8BD5\u540C\u4E00\u5165\u53E3"
      };
    const value = JSON.parse(result.stdout);
    if (name2 === "preview" && !value.reviewable_files?.some((item) => item.path === "probe.mjs"))
      throw Error("OCR_PREVIEW_INCOMPLETE");
    if (name2 === "rules" && !value.groups?.some((group) => group.files.includes("probe.mjs")))
      throw Error("OCR_RULES_INCOMPLETE");
  }
  return {
    status: "pass",
    preview: "pass",
    rules: "pass",
    semanticReview: "requires-selected-model"
  };
}

// tools/v2/hosts/safe-codex-remove.mjs
import {
  existsSync as existsSync14,
  lstatSync as lstatSync9,
  mkdirSync as mkdirSync10,
  readFileSync as readFileSync13,
  readdirSync as readdirSync5,
  writeFileSync as writeFileSync11
} from "node:fs";
import { dirname as dirname11, isAbsolute as isAbsolute13, join as join18, relative as relative4, resolve as resolve9, sep as sep3 } from "node:path";
import { createHash as createHash8 } from "node:crypto";
var hash3 = (bytes2) => createHash8("sha256").update(bytes2).digest("hex");
function noLinks3(path) {
  for (let p = path; ; p = dirname11(p)) {
    try {
      if (lstatSync9(p).isSymbolicLink()) throw Error("SYMLINK_NOT_ALLOWED");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (dirname11(p) === p) break;
  }
}
function files(root, prefix = "") {
  return readdirSync5(join18(root, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = [prefix, entry.name].filter(Boolean).join("/");
    if (entry.isSymbolicLink()) throw Error("SYMLINK_NOT_ALLOWED");
    if (entry.isDirectory()) return files(root, path);
    if (!entry.isFile()) throw Error("SPECIAL_FILE_NOT_ALLOWED");
    return [{ path, sha256: hash3(readFileSync13(join18(root, path))) }];
  }).sort((a, b) => a.path.localeCompare(b.path));
}
var json3 = (path) => JSON.parse(readFileSync13(path, "utf8"));
var outside2 = (parent, child) => {
  const rel = relative4(parent, child);
  return rel === ".." || rel.startsWith(`..${sep3}`) || isAbsolute13(rel);
};
function codexCacheInUse(native3) {
  return process.platform === "win32" && native3?.status !== 0 && /\bos error 32\b/i.test(native3?.stderr ?? "");
}
function verifiedRetryBackup(root, { installed, pluginId: pluginId3, ownership, expected }) {
  if (!existsSync14(root)) return;
  for (const entry of readdirSync5(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^remove-[a-f0-9-]{36}$/i.test(entry.name)) continue;
    const candidate = join18(root, entry.name);
    try {
      const receiptPath = join18(candidate, "receipt.json");
      const cache = join18(candidate, "cache");
      noLinks3(receiptPath);
      noLinks3(cache);
      const receipt = json3(receiptPath);
      if (receipt.status === "native-failed-preserved" && receipt.nativeInvoked === true && codexCacheInUse(receipt.native) && isAbsolute13(receipt.installed ?? "") && relative4(receipt.installed, installed) === "" && receipt.pluginId === pluginId3 && receipt.baselineOwnershipSHA256 === ownership && JSON.stringify(receipt.snapshot) === JSON.stringify(expected) && JSON.stringify(files(cache)) === JSON.stringify(expected))
        return candidate;
    } catch {
    }
  }
}
function safeCodexRemove({
  codexHome,
  baseline,
  marketplace: marketplace2,
  backup,
  binary,
  execute = false,
  retryPartial = false
}) {
  if (typeof execute !== "boolean") throw Error("EXECUTE_BOOLEAN_REQUIRED");
  for (const path of [codexHome, baseline, backup]) {
    if (!isAbsolute13(path)) throw Error("ABSOLUTE_PATH_REQUIRED");
    noLinks3(resolve9(path));
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(marketplace2)) throw Error("MARKETPLACE_REQUIRED");
  const meta = json3(join18(baseline, ".codex-plugin/plugin.json"));
  if (meta.name !== "asam-ui-development" || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(meta.version))
    throw Error("BASELINE_IDENTITY");
  const expected = files(baseline);
  const owner = json3(join18(baseline, "ownership.json"));
  if (owner.owner !== meta.name || owner.host !== "codex" || owner.schemaVersion !== 1 || JSON.stringify(expected.filter((f) => f.path !== "ownership.json")) !== JSON.stringify(owner.files))
    throw Error("BASELINE_INTEGRITY");
  const pluginRoot = join18(codexHome, "plugins/cache", marketplace2, meta.name);
  const installed = join18(pluginRoot, meta.version);
  noLinks3(installed);
  if (!outside2(codexHome, backup) || !outside2(baseline, backup) || !outside2(backup, baseline))
    throw Error("INDEPENDENT_BACKUP_REQUIRED");
  if (existsSync14(backup)) throw Error("BACKUP_EXISTS");
  const present2 = existsSync14(installed);
  if (!present2 && !retryPartial) throw Error("CACHE_NOT_FOUND");
  const versions = existsSync14(pluginRoot) ? readdirSync5(pluginRoot) : [];
  if (versions.some((version) => version !== meta.version) || versions.length > 1)
    throw Error("MULTIPLE_CACHE_VERSIONS_REVIEW_REQUIRED");
  const actual = present2 ? files(installed) : [];
  const before = new Map(expected.map((f) => [f.path, f.sha256]));
  const after = new Map(actual.map((f) => [f.path, f.sha256]));
  const changed = [.../* @__PURE__ */ new Set([...before.keys(), ...after.keys()])].sort().filter((path) => before.get(path) !== after.get(path)).map((path) => ({
    path,
    kind: !before.has(path) ? "added" : !after.has(path) ? "missing" : "modified",
    baselineSHA256: before.get(path) ?? null,
    installedSHA256: after.get(path) ?? null
  }));
  const pluginId3 = `${meta.name}@${marketplace2}`;
  const ownership = hash3(readFileSync13(join18(baseline, "ownership.json")));
  const retryOf = process.platform === "win32" && retryPartial && execute && changed.length > 0 && changed.every((change) => change.kind === "missing") ? verifiedRetryBackup(dirname11(backup), { installed, pluginId: pluginId3, ownership, expected }) : void 0;
  if (!present2 && !retryOf) throw Error("CACHE_NOT_FOUND");
  mkdirSync10(backup, { recursive: true });
  if (!retryOf) {
    mkdirSync10(join18(backup, "cache"));
    for (const file2 of actual) {
      const target = join18(backup, "cache", file2.path);
      mkdirSync10(dirname11(target), { recursive: true });
      writeFileSync11(target, readFileSync13(join18(installed, file2.path)));
    }
    if (JSON.stringify(files(join18(backup, "cache"))) !== JSON.stringify(actual))
      throw Error("SNAPSHOT_CHANGED_RETRY_WITH_NEW_BACKUP");
  }
  const current = () => existsSync14(installed) ? files(installed) : [];
  if (JSON.stringify(current()) !== JSON.stringify(actual))
    throw Error("SNAPSHOT_CHANGED_RETRY_WITH_NEW_BACKUP");
  const receipt = {
    status: changed.length && !retryOf ? "blocked-modified" : "preserved-ready",
    pluginId: pluginId3,
    installed,
    backup,
    baselineOwnershipSHA256: ownership,
    preservedPaths: (retryOf ? expected : actual).map((f) => f.path),
    changes: changed,
    snapshot: retryOf ? expected : actual,
    ...retryOf ? { retryOf } : {},
    nativeInvoked: false,
    nextStep: changed.length && !retryOf ? "Keep the installed cache and this full backup. Review each changes path, merge wanted edits into maintained source, and only after resolving them run again with a new backup. Do not run native plugin remove or delete files to bypass this check." : "Full cache backup verified. Execute through this guard with a new backup to remove; keep this backup for recovery."
  };
  const save = () => writeFileSync11(join18(backup, "receipt.json"), JSON.stringify(receipt, null, "	") + "\n");
  save();
  if (changed.length && !retryOf || !execute) return receipt;
  if (!isAbsolute13(binary) || !existsSync14(binary)) throw Error("EXPLICIT_CODEX_BINARY_REQUIRED");
  if (JSON.stringify(current()) !== JSON.stringify(actual))
    throw Error("CACHE_CHANGED_REMOVE_ABORTED");
  const result = loggedSpawnSync(binary, ["plugin", "remove", receipt.pluginId, "--json"], {
    cwd: codexHome,
    env: { ...process.env, CODEX_HOME: codexHome },
    encoding: "utf8",
    windowsHide: true,
    timeout: 3e4
  });
  receipt.nativeInvoked = true;
  receipt.native = {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    error: result.error?.message
  };
  receipt.status = result.status === 0 && !existsSync14(installed) ? "removed-preserved" : "native-failed-preserved";
  receipt.nextStep = "Retain backup/cache and receipt. Restore edits manually into maintained source; do not restore or overwrite Codex registries from this snapshot.";
  save();
  return receipt;
}
if (false) {
  try {
    const result = safeCodexRemove(json3(process.argv[2]));
    console.log(JSON.stringify(result));
    if (!["removed-preserved", "preserved-ready"].includes(result.status)) process.exitCode = 2;
  } catch (error) {
    console.error(
      JSON.stringify({ status: "fail", code: error.message, nativeRemovalNotAssumed: true })
    );
    process.exitCode = 1;
  }
}

// tools/v2/hosts/codex-oneclick.mjs
var name = "asam-ui-development";
var marketplace = "asam-ui-local";
var pluginId2 = `${name}@${marketplace}`;
var pathKey = (path) => {
  const value = resolve10(path.replace(/^\\\\\?\\/, ""));
  return process.platform === "win32" ? value.toLowerCase() : value;
};
var hashFile = (path) => sha(readFileSync14(path));
function atomic2(path, value, previous) {
  noLinks2(path);
  const current = existsSync15(path) ? readFileSync14(path) : null;
  if (previous === null ? current !== null : current === null || !current.equals(previous))
    throw Error("CODEX_INSTALLER_CONFIG_CHANGED");
  const incoming = `${path}.incoming-${randomUUID11()}`;
  writeFileSync12(incoming, JSON.stringify(value, null, "	") + "\n", { flag: "wx", mode: 384 });
  try {
    renameSync9(incoming, path);
  } finally {
    if (existsSync15(incoming)) unlinkSync10(incoming);
  }
}
function copy2(source, target) {
  for (const file2 of inventory(source))
    write2(join19(target, file2.path), readFileSync14(join19(source, file2.path)));
  verify(target);
}
function native2(binary, codexHome, args) {
  const result = loggedSpawnSync(binary, args, {
    cwd: codexHome,
    env: { ...process.env, CODEX_HOME: codexHome },
    encoding: "utf8",
    windowsHide: true,
    timeout: 6e4,
    maxBuffer: 2 * 1024 * 1024
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || result.stderr || result.stdout;
    if (/failed to load configuration|invalid type:.*expected a boolean/.test(detail))
      throw Error(
        `CODEX_CONFIG_INCOMPATIBLE: \u5F53\u524D Codex CLI \u65E0\u6CD5\u8BFB\u53D6\u73B0\u6709\u914D\u7F6E\uFF0C\u8BF7\u6838\u5BF9 CLI \u4E0E\u684C\u9762\u7248\u672C\u53CA config.toml \u6307\u5B9A\u4F4D\u7F6E\uFF1B\u5B89\u88C5\u5668\u672A\u4FEE\u6539\u8BE5\u914D\u7F6E\u3002CLI\uFF1A${binary}
\u539F\u59CB\u8BCA\u65AD\uFF1A${detail}`
      );
    throw Error(
      `CODEX_NATIVE_FAILED: Codex \u539F\u751F\u547D\u4EE4\u6267\u884C\u5931\u8D25\uFF08${args.slice(0, 3).join(" ")}\uFF09\u3002
\u539F\u59CB\u8BCA\u65AD\uFF1A${detail}`
    );
  }
  return JSON.parse(result.stdout);
}
function observation(binary, codexHome) {
  const markets = native2(binary, codexHome, [
    "plugin",
    "marketplace",
    "list",
    "--json"
  ]).marketplaces;
  const plugins = native2(binary, codexHome, [
    "plugin",
    "list",
    "--marketplace",
    marketplace,
    "--json"
  ]).installed;
  if (!Array.isArray(markets) || !Array.isArray(plugins))
    throw Error("CODEX_CLI_RESPONSE_UNSUPPORTED");
  const selected = markets.filter((item) => item.name === marketplace);
  if (selected.length > 1 || plugins.some((item) => item.pluginId !== pluginId2))
    throw Error("CODEX_MARKETPLACE_CONFLICT");
  if (plugins.length > 1) throw Error("CODEX_MULTIPLE_INSTALLATIONS");
  return { market: selected[0], installed: plugins[0] };
}
function validateState(state, codexHome, observed, verifyCache = true) {
  if (!state) {
    if (observed.market || observed.installed)
      throw Error(
        "CODEX_UNMANAGED_INSTALLATION: preserve existing installation and review its source"
      );
    return;
  }
  if (state.schemaVersion !== 1 || state.owner !== name || typeof state.root !== "string" || !isAbsolute14(state.root) || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(state.version || ""))
    throw Error("CODEX_INSTALLER_STATE_INVALID");
  const rel = relative5(join19(codexHome, "asam-ui", "marketplaces"), resolve10(state.root));
  if (!rel || isAbsolute14(rel) || rel === ".." || rel.startsWith(`..${sep4}`))
    throw Error("CODEX_INSTALLER_STATE_INVALID");
  noLinks2(state.root);
  const base = join19(state.root, "codex", name);
  if (verify(base).host !== "codex" || json2(join19(base, ".codex-plugin/plugin.json")).version !== state.version || hashFile(join19(base, "ownership.json")) !== state.ownershipSHA256 || hashFile(join19(state.root, ".agents/plugins/marketplace.json")) !== state.catalogSHA256)
    throw Error("CODEX_MANAGED_SOURCE_CHANGED");
  if (observed.market && pathKey(observed.market.root) !== pathKey(state.root))
    throw Error("CODEX_MARKETPLACE_CONFLICT");
  if (observed.installed) {
    if (observed.installed.version !== state.version || observed.installed.enabled !== true)
      throw Error("CODEX_INSTALLED_STATE_CONFLICT");
    if (!verifyCache) return;
    const installed = join19(codexHome, "plugins/cache", marketplace, name, state.version);
    noLinks2(installed);
    verify(installed);
    if (hashFile(join19(installed, "ownership.json")) !== state.ownershipSHA256)
      throw Error("CODEX_INSTALLED_SOURCE_CONFLICT");
  }
}
function codexCacheBusy(report) {
  report.message = "Codex \u63D2\u4EF6\u6587\u4EF6\u6B63\u88AB\u5360\u7528\u3002\u8BF7\u5B8C\u5168\u9000\u51FA Codex \u540E\u91CD\u8BD5\u3002";
  throw Error("CODEX_CACHE_IN_USE");
}
function removeOwned(binary, codexHome, state, backupRoot, report, retryPartial = false) {
  const backup = join19(backupRoot, `remove-${randomUUID11()}`);
  let result;
  try {
    result = safeCodexRemove({
      codexHome,
      baseline: join19(state.root, "codex", name),
      marketplace,
      backup,
      binary,
      execute: true,
      retryPartial
    });
  } catch (error) {
    if (process.platform === "win32" && error.code === "EBUSY" && isAbsolute14(error.path ?? "")) {
      const installed = join19(codexHome, "plugins/cache", marketplace, name, state.version);
      const path = relative5(installed, error.path);
      if (!isAbsolute14(path) && path !== ".." && !path.startsWith(`..${sep4}`))
        codexCacheBusy(report);
    }
    throw error;
  }
  report.backups.push(backup);
  if (result.retryOf) report.backups.push(result.retryOf);
  if (codexCacheInUse(result.native)) codexCacheBusy(report);
  if (result.status === "blocked-modified") {
    report.message = "Codex \u63D2\u4EF6\u6587\u4EF6\u4E0E\u539F\u5B89\u88C5\u8BB0\u5F55\u4E0D\u7B26\u3002\u5DF2\u4FDD\u7559\u73B0\u6709\u6587\u4EF6\u548C\u5907\u4EFD\uFF0C\u8BF7\u67E5\u770B\u65E5\u5FD7\u3002";
    throw Error("CODEX_REMOVE_MODIFIED_CONTENT_PRESERVED");
  }
  if (result.status === "native-failed-preserved")
    report.message = "Codex \u672A\u80FD\u5B8C\u6210\u5378\u8F7D\u3002\u5DF2\u4FDD\u7559\u63D2\u4EF6\u5907\u4EFD\uFF0C\u8BF7\u67E5\u770B\u65E5\u5FD7\u4E2D\u7684\u5177\u4F53\u539F\u56E0\u3002";
  if (result.status !== "removed-preserved") throw Error(`CODEX_REMOVE_${result.status}`);
}
async function runCodexOneClick({
  source,
  binary,
  codexHome = process.env.CODEX_HOME || join19(homedir9(), ".codex"),
  backupRoot = process.env.ASAM_CODEX_BACKUP_ROOT || join19(homedir9(), ".asam-ui-backups/codex"),
  action = "install",
  allowDownload = true,
  signal
} = {}) {
  if (!["install", "uninstall"].includes(action)) throw Error("INVALID_INSTALL_ACTION");
  assertHostRuntime("codex");
  if (typeof binary !== "string" || !isAbsolute14(binary)) throw Error("CODEX_CLI_REQUIRED");
  binary = realpathSync7(binary);
  const roots = action === "uninstall" ? [codexHome] : [source, codexHome];
  for (const path of [binary, backupRoot, ...roots]) {
    if (typeof path !== "string" || !isAbsolute14(path)) throw Error("ABSOLUTE_PATH_REQUIRED");
    noLinks2(path);
  }
  codexHome = resolve10(codexHome);
  backupRoot = resolve10(backupRoot);
  for (const parent of roots) {
    const rel = relative5(parent, backupRoot);
    if (!rel || !isAbsolute14(rel) && rel !== ".." && !rel.startsWith(`..${sep4}`))
      throw Error("INDEPENDENT_BACKUP_REQUIRED");
  }
  binary = realpathSync7(binary);
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major !== 22 || minor < 19) throw Error("NODE_22_19_OR_LATER_REQUIRED");
  let version;
  if (action !== "uninstall") {
    source = resolve10(source);
    if (verify(source).host !== "codex") throw Error("CODEX_PACKAGE_REQUIRED");
    const metadata = json2(join19(source, ".codex-plugin/plugin.json"));
    version = metadata.version;
    if (metadata.name !== name || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version || ""))
      throw Error("CODEX_PLUGIN_IDENTITY");
  }
  const executable = loggedSpawnSync(binary, ["--version"], {
    encoding: "utf8",
    timeout: 1e4,
    windowsHide: true
  });
  if (executable.error || executable.status !== 0 || !/^codex-cli \d+\./m.test(executable.stdout))
    throw Error("CODEX_CLI_REQUIRED");
  mkdirSync11(codexHome, { recursive: true });
  const manager = join19(codexHome, "asam-ui");
  noLinks2(manager);
  mkdirSync11(manager, { recursive: true });
  const lock = join19(manager, "installer.lock");
  noLinks2(lock);
  const statePath = join19(manager, "installer-state.json");
  noLinks2(statePath);
  const output = join19(manager, "receipts", randomUUID11());
  noLinks2(output);
  mkdirSync11(output, { recursive: true });
  const report = {
    schemaVersion: 1,
    action,
    version,
    codexVersion: executable.stdout.trim(),
    codexBinary: binary,
    node: realpathSync7(process.execPath),
    codexHome,
    output,
    backups: [],
    hostUi: "pending",
    selectedModelSkill: "pending",
    hostTrust: "user-action-if-requested"
  };
  const fd = openSync7(lock, "wx");
  report.status = "running";
  const progress = installerProgress({ report, file: join19(output, "INSTALLATION.json") });
  try {
    progress.update({
      phase: "host-registration",
      message: "\u6B63\u5728\u8BFB\u53D6 Codex \u63D2\u4EF6\u767B\u8BB0\uFF0C\u6BCF\u6761 Codex \u547D\u4EE4\u6700\u591A\u7B49\u5F85 60 \u79D2\u2026"
    });
    let stateBytes = existsSync15(statePath) ? readFileSync14(statePath) : null;
    let state = stateBytes ? JSON.parse(stateBytes.toString("utf8")) : null;
    let observed = observation(binary, codexHome);
    const retryPartial = process.platform === "win32" && action === "uninstall";
    validateState(state, codexHome, observed, !retryPartial);
    if (action === "uninstall") {
      report.version = state?.version ?? observed.installed?.version;
      progress.update({
        phase: "uninstall",
        message: "\u6B63\u5728\u68C0\u67E5\u5E76\u5907\u4EFD\u5DF2\u6709\u63D2\u4EF6\uFF0C\u7136\u540E\u5378\u8F7D\u672C\u63D2\u4EF6\u2026"
      });
      if (observed.installed) {
        removeOwned(binary, codexHome, state, backupRoot, report, retryPartial);
        if (retryPartial) {
          observed = observation(binary, codexHome);
          validateState(state, codexHome, observed, false);
          if (observed.installed) throw Error("CODEX_UNINSTALL_VERIFICATION_FAILED");
        }
      }
      if (retryPartial && state) {
        const remaining = join19(
          codexHome,
          "plugins/cache",
          marketplace,
          name,
          state.version
        );
        noLinks2(remaining);
        if (existsSync15(remaining)) throw Error("CODEX_UNINSTALL_VERIFICATION_FAILED");
      }
      if (observed.market)
        native2(binary, codexHome, [
          "plugin",
          "marketplace",
          "remove",
          marketplace,
          "--json"
        ]);
      observed = observation(binary, codexHome);
      if (observed.installed || observed.market)
        throw Error("CODEX_UNINSTALL_VERIFICATION_FAILED");
      report.operation = state && report.backups.length ? "removed" : "absent";
    } else {
      progress.update({ phase: "prerequisites", message: "\u6B63\u5728\u68C0\u67E5 Git \u548C\u5DE5\u5177\u914D\u7F6E\u2026" });
      const git = loggedSpawnSync("git", ["--version"], {
        encoding: "utf8",
        timeout: 1e4,
        windowsHide: true
      });
      if (git.error || git.status !== 0) throw Error("GIT_REQUIRED_FOR_OCR");
      const settingsPath = join19(codexHome, "asam-ui-tools.json");
      noLinks2(settingsPath);
      const settingsBytes = existsSync15(settingsPath) ? readFileSync14(settingsPath) : null;
      const settings = settingsBytes ? JSON.parse(settingsBytes.toString("utf8")) : {};
      if (!settings || typeof settings !== "object" || Array.isArray(settings) || Object.keys(settings).some(
        (key) => !["cacheRoot", "binary", "downloadTimeoutMs"].includes(key)
      ))
        throw Error("INVALID_HOST_TOOL_SETTINGS");
      const defaults = hostToolDefaults(
        "codex",
        { ...process.env, CODEX_HOME: codexHome },
        settings
      );
      report.ocr = await prepareTool({
        ...defaults,
        allowDownload,
        signal,
        onProgress: progress.update
      });
      signal?.throwIfAborted();
      if (report.ocr.status !== "pass")
        throw Error(`OCR_PREPARATION_${report.ocr.code || report.ocr.status}`);
      progress.update({ phase: "deploying", message: "\u6B63\u5728\u6821\u9A8C\u5E76\u90E8\u7F72\u63D2\u4EF6\u6587\u4EF6\u2026" });
      const node = realpathSync7(process.execPath);
      const reusable = state && state.inputOwnershipSHA256 === hashFile(join19(source, "ownership.json")) && state.node === node && state.ocrBinary === report.ocr.binary;
      if (!reusable) {
        const root = join19(manager, "marketplaces", `${version}-${randomUUID11()}`);
        noLinks2(root);
        const base = join19(root, "codex", name);
        copy2(source, base);
        const mcpPath = join19(base, ".mcp.json"), mcp = json2(mcpPath);
        if (mcp.mcpServers?.["asam-ui"]?.command !== "node" || mcp.mcpServers["asam-ui"].cwd !== ".")
          throw Error("CODEX_MCP_DESCRIPTOR_MISMATCH");
        mcp.mcpServers["asam-ui"].command = node;
        mcp.mcpServers["asam-ui"].env = {
          ...mcp.mcpServers["asam-ui"].env,
          ASAM_TOOLS_CONFIG_DIR: codexHome,
          ASAM_OCR_CACHE_ROOT: defaults.cacheRoot,
          ASAM_OCR_BINARY: report.ocr.binary
        };
        write2(mcpPath, mcp);
        const owner = json2(join19(base, "ownership.json"));
        owner.files = inventory(base).filter((item) => item.path !== "ownership.json");
        write2(join19(base, "ownership.json"), owner);
        verify(base);
        const { interface: pluginInterface } = json2(join19(base, ".codex-plugin/plugin.json"));
        const displayName = pluginInterface?.displayName ?? name;
        write2(join19(root, ".agents/plugins/marketplace.json"), {
          name: marketplace,
          interface: { displayName },
          plugins: [
            {
              name,
              source: { source: "local", path: `./codex/${name}` },
              interface: { displayName },
              policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
              category: "Developer Tools"
            }
          ]
        });
        if (observed.installed) removeOwned(binary, codexHome, state, backupRoot, report);
        if (observed.market)
          native2(binary, codexHome, [
            "plugin",
            "marketplace",
            "remove",
            marketplace,
            "--json"
          ]);
        state = {
          schemaVersion: 1,
          owner: name,
          root,
          version,
          node,
          ocrBinary: report.ocr.binary,
          inputOwnershipSHA256: hashFile(join19(source, "ownership.json")),
          ownershipSHA256: hashFile(join19(base, "ownership.json")),
          catalogSHA256: hashFile(join19(root, ".agents/plugins/marketplace.json"))
        };
        atomic2(statePath, state, stateBytes);
        stateBytes = readFileSync14(statePath);
        observed = observation(binary, codexHome);
      }
      progress.update({
        phase: "registering",
        message: "\u6B63\u5728\u66F4\u65B0 Codex \u672C\u5730\u5E02\u573A\u53CA\u63D2\u4EF6\u767B\u8BB0\uFF0C\u6BCF\u6761 Codex \u547D\u4EE4\u6700\u591A\u7B49\u5F85 60 \u79D2\u2026"
      });
      if (!observed.market)
        native2(binary, codexHome, ["plugin", "marketplace", "add", state.root, "--json"]);
      if (!observed.installed)
        native2(binary, codexHome, ["plugin", "add", pluginId2, "--json"]);
      atomic2(statePath, state, stateBytes);
      const settingsValue = {
        cacheRoot: defaults.cacheRoot,
        binary: report.ocr.binary,
        downloadTimeoutMs: defaults.downloadTimeoutMs
      };
      if (settingsBytes && settingsBytes.toString("utf8") !== JSON.stringify(settingsValue, null, "	") + "\n") {
        const backup = join19(backupRoot, `settings-${randomUUID11()}.json`);
        noLinks2(backup);
        mkdirSync11(dirname12(backup), { recursive: true });
        writeFileSync12(backup, settingsBytes, { flag: "wx", mode: 384 });
        report.backups.push(backup);
      }
      atomic2(settingsPath, settingsValue, settingsBytes);
      observed = observation(binary, codexHome);
      validateState(state, codexHome, observed);
      if (!observed.installed) throw Error("CODEX_PLUGIN_NOT_INSTALLED");
      const installed = join19(codexHome, "plugins/cache", marketplace, name, state.version);
      const service = json2(join19(installed, ".mcp.json")).mcpServers["asam-ui"];
      progress.update({
        phase: "mcp-probe",
        message: "\u6B63\u5728\u8FDE\u63A5 MCP\u3001\u5217\u51FA\u5DE5\u5177\u5E76\u8C03\u7528 discover/read\u2026"
      });
      report.mcp = await probeMcp(service, { source, cwd: installed, signal });
      signal?.throwIfAborted();
      progress.update({ phase: "ocr-probe", message: "\u6B63\u5728\u6267\u884C OCR \u9009\u6587\u4EF6\u4E0E\u89C4\u5219\u89E3\u6790\u81EA\u68C0\u2026" });
      report.ocrProbe = await ocrProbe(report.ocr.binary, output, progress.update, {
        signal
      });
      if (report.ocrProbe.status !== "pass") throw Error("OCR_RULE_PROBE_FAILED");
      report.operation = reusable && report.backups.length === 0 ? "unchanged-or-restored" : "installed";
      report.installed = installed;
    }
    report.status = "pass";
    progress.update({
      phase: "complete",
      message: action === "uninstall" ? "\u63D2\u4EF6\u5378\u8F7D\u5B8C\u6210\u3002" : "\u63D2\u4EF6\u5B89\u88C5\u53CA MCP/OCR \u81EA\u68C0\u5168\u90E8\u5B8C\u6210\u3002"
    });
  } catch (error) {
    report.status = "partial";
    report.code = error.code || error.message;
    progress.update({
      phase: "failed",
      message: "\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u5177\u4F53\u539F\u56E0\u53CA\u5F53\u524D\u9636\u6BB5\u5DF2\u4FDD\u5B58\u5230\u65E5\u5FD7\u3002"
    });
  } finally {
    try {
      progress.close();
    } finally {
      closeSync7(fd);
      unlinkSync10(lock);
    }
  }
  return report;
}
if (false) {
  try {
    const report = await runCodexOneClick({
      source: resolve10(dirname12(fileURLToPath(import.meta.url)), "../../.."),
      binary: process.env.ASAM_CODEX_BINARY,
      action: process.env.ASAM_INSTALL_ACTION || "install",
      allowDownload: process.env.ASAM_INSTALL_ALLOW_DOWNLOAD !== "0"
    });
    console.log(
      report.status === "pass" ? report.action === "uninstall" ? "Codex \u63D2\u4EF6\u5DF2\u5378\u8F7D\uFF0C\u5171\u4EAB\u5DE5\u5177\u53CA\u5907\u4EFD\u4FDD\u7559\u3002" : "Codex \u63D2\u4EF6\u5B89\u88C5\u4E0E MCP/OCR \u81EA\u68C0\u901A\u8FC7\u3002\u8BF7\u91CD\u65B0\u6253\u5F00 Codex \u5E76\u65B0\u5EFA\u5BF9\u8BDD\u6D4B\u8BD5\u3002" : report.message || installerMessage(report.code)
    );
    console.log(`\u7ED3\u679C\uFF1A${join19(report.output, "INSTALLATION.json")}`);
    if (report.status !== "pass" && report.ocr?.download)
      console.error(ocrDownloadMessage(report.ocr));
    process.exitCode = report.status === "pass" ? 0 : 2;
  } catch (error) {
    console.error(installerMessage(error));
    process.exitCode = 2;
  }
}

// tools/v2/hosts/oneclick.mjs
import {
  existsSync as existsSync17,
  readFileSync as readFileSync16,
  readdirSync as readdirSync7,
  mkdirSync as mkdirSync13,
  writeFileSync as writeFileSync14,
  renameSync as renameSync11
} from "node:fs";
import { accessSync as accessSync2, constants as constants4, statfsSync, statSync as statSync4 } from "node:fs";
import { dirname as dirname14, isAbsolute as isAbsolute16, join as join21, resolve as resolve12 } from "node:path";
import { homedir as homedir10 } from "node:os";
import { randomUUID as randomUUID13 } from "node:crypto";
import { createInterface } from "node:readline/promises";

// tools/v2/hosts/workbuddy-uninstall.mjs
import {
  existsSync as existsSync16,
  readFileSync as readFileSync15,
  readdirSync as readdirSync6,
  mkdirSync as mkdirSync12,
  renameSync as renameSync10,
  openSync as openSync8,
  closeSync as closeSync8,
  unlinkSync as unlinkSync11,
  writeFileSync as writeFileSync13
} from "node:fs";
import { dirname as dirname13, isAbsolute as isAbsolute15, join as join20, resolve as resolve11 } from "node:path";
import { randomUUID as randomUUID12 } from "node:crypto";
import { isDeepStrictEqual as isDeepStrictEqual3 } from "node:util";
var id2 = "asam-ui-development";
var object4 = (value) => value && typeof value === "object" && !Array.isArray(value);
var bytesAt2 = (path) => existsSync16(path) ? readFileSync15(path) : null;
var same2 = (left, right) => left === null ? right === null : right !== null && left.equals(right);
function read2(path, fallback) {
  const bytes2 = bytesAt2(path);
  return {
    path,
    before: bytes2,
    value: bytes2 ? JSON.parse(bytes2.toString("utf8").replace(/^\uFEFF/, "")) : fallback
  };
}
function replace2(path, bytes2) {
  noLinks2(path);
  mkdirSync12(dirname13(path), { recursive: true });
  const incoming = `${path}.asam-uninstall-${randomUUID12()}`;
  writeFileSync13(incoming, bytes2, { flag: "wx", mode: 384 });
  try {
    renameSync10(incoming, path);
  } finally {
    if (existsSync16(incoming)) unlinkSync11(incoming);
  }
}
function uninstallExpert({ configRoot, userId, apply = false } = {}) {
  if (!isAbsolute15(configRoot) || !/^[-a-zA-Z0-9_]{1,100}$/.test(userId || "") || typeof apply !== "boolean")
    throw Error("EXPLICIT_UNINSTALL_INPUT_REQUIRED");
  configRoot = resolve11(configRoot);
  noLinks2(configRoot);
  const target = join20(configRoot, "plugins/marketplaces/my-experts/plugins", id2);
  const paths2 = [
    join20(configRoot, "plugins/marketplaces/my-experts/.codebuddy-plugin/marketplace.json"),
    join20(configRoot, "experts/custom", userId, "experts.json"),
    join20(configRoot, "mcp.json")
  ];
  for (const path of [target, ...paths2]) noLinks2(path);
  const owner = existsSync16(target) ? verify(target) : null;
  if (owner && owner.host !== "workbuddy") throw Error("WORKBUDDY_PACKAGE_REQUIRED");
  const ownership = owner ? sha(readFileSync15(join20(target, "ownership.json"))) : null;
  const cache = planWorkBuddyCache({ configRoot, readOnly: !apply, action: "remove" });
  const items = [
    read2(paths2[0], { name: "my-experts", plugins: [] }),
    read2(paths2[1], []),
    read2(paths2[2], {})
  ];
  const [market, list, mcp] = items.map((item) => item.value);
  if (!object4(market) || market.name !== "my-experts" || !Array.isArray(market.plugins) || market.plugins.some((item) => !object4(item)) || market.plugins.filter((item) => item.name === id2).length > 1 || !Array.isArray(list) || list.some((item) => typeof item !== "string"))
    throw Error("EXPERT_REGISTRY_CONFLICT");
  const entry = market.plugins.find((item) => item.name === id2);
  if (entry && entry.source !== `./plugins/${id2}`) throw Error("EXPERT_SOURCE_CONFLICT");
  if (!object4(mcp) || mcp.mcpServers !== void 0 && !object4(mcp.mcpServers))
    throw Error("INVALID_MCP_CONFIG");
  const service = mcp.mcpServers?.["asam-ui"];
  const mcpOwner = mcpOwnership(configRoot, service);
  if (service !== void 0 && !mcpOwner.value && (!owner || !isDeepStrictEqual3(service, mcpConfiguration(target))))
    throw Error("ASAM_MCP_ENTRY_CONFLICT");
  const normalized = (path) => process.platform === "win32" ? resolve11(path).toLowerCase() : resolve11(path);
  if (service !== void 0 && (!object4(service) || !isAbsolute15(service.command || "") || !Array.isArray(service.args) || service.args.length !== 1 || typeof service.args[0] !== "string" || !isAbsolute15(service.args[0]) || normalized(service.args[0]) !== normalized(join20(target, "runtime/mcp-entry.mjs")) || JSON.stringify(service.env) !== JSON.stringify({ ASAM_AGENT_VALIDATION: "1" }) || Object.keys(service).some((key) => !["command", "args", "env"].includes(key))))
    throw Error("ASAM_MCP_ENTRY_CONFLICT");
  const references = [];
  references.push({ path: mcpOwner.path, before: mcpOwner.before });
  const custom = join20(configRoot, "experts/custom");
  noLinks2(custom);
  if (existsSync16(custom))
    for (const account of readdirSync6(custom, { withFileTypes: true })) {
      if (account.name === userId) continue;
      if (account.isSymbolicLink()) throw Error("SYMLINK_NOT_ALLOWED");
      if (!account.isDirectory()) continue;
      const path = join20(custom, account.name, "experts.json");
      noLinks2(path);
      const other = read2(path, []);
      if (!Array.isArray(other.value) || other.value.some((value) => typeof value !== "string"))
        throw Error("EXPERT_REGISTRY_CONFLICT");
      if (other.value.includes(id2)) throw Error("EXPERT_USED_BY_ANOTHER_ACCOUNT");
      references.push(other);
    }
  const changes = [Boolean(entry), list.includes(id2), service !== void 0];
  market.plugins = market.plugins.filter((item) => item.name !== id2);
  items[1].value = list.filter((item) => item !== id2);
  if (service !== void 0) delete mcp.mcpServers["asam-ui"];
  for (let n = 0; n < items.length; n++)
    items[n].after = changes[n] ? Buffer.from(JSON.stringify(items[n].value, null, "	") + "\n") : items[n].before;
  if (cache) items.push(cache, ...cache.registration);
  const plan = {
    status: "planned",
    operation: owner || cache || changes.some(Boolean) ? "remove" : "absent",
    target,
    configRoot,
    userId,
    removesMcp: service !== void 0,
    preservesSharedTools: true
  };
  if (!apply) return plan;
  const locks = ["asam-expert-install.lock", "mcp.json.asam-install.lock"].map(
    (name2) => join20(configRoot, name2)
  );
  for (const path of [...locks, join20(configRoot, "installation-staging", id2)]) {
    noLinks2(path);
    if (existsSync16(path)) throw Error("PREVIOUS_INSTALLATION_REQUIRES_RECOVERY");
  }
  if (plan.operation === "absent") return { ...plan, status: "absent", backup: null };
  const backup = join20(configRoot, "installation-backups", id2, `uninstall-${randomUUID12()}`);
  noLinks2(backup);
  const transaction = join20(backup, "transaction.json");
  const acquired = [], written = [];
  let moved = false;
  let movedCache = false;
  let releaseCache;
  try {
    for (const path of locks) acquired.push({ path, fd: openSync8(path, "wx") });
    if (cache) {
      releaseCache = lockWorkBuddyCache(cache);
      assertWorkBuddyCacheUnchanged(cache);
    }
    for (const item of [...items, ...references])
      if (!same2(item.before, bytesAt2(item.path))) throw Error("UNINSTALL_CONFIG_CHANGED");
    if (owner) {
      verify(target);
      if (sha(readFileSync15(join20(target, "ownership.json"))) !== ownership)
        throw Error("UNINSTALL_EXPERT_CHANGED");
    } else if (existsSync16(target)) throw Error("UNINSTALL_EXPERT_CHANGED");
    mkdirSync12(backup, { recursive: true });
    for (const [n, item] of items.entries())
      if (item.before)
        writeFileSync13(join20(backup, `registry-${n}.json`), item.before, {
          flag: "wx",
          mode: 384
        });
    write2(transaction, { ...plan, phase: "prepared", backup });
    if (owner) {
      renameSync10(target, join20(backup, "expert"));
      moved = true;
    }
    if (cache?.snapshots.length) {
      renameSync10(cache.target, join20(backup, "cache"));
      movedCache = true;
    }
    for (const item of items) {
      if (same2(item.before, item.after)) continue;
      if (!same2(item.before, bytesAt2(item.path))) throw Error("UNINSTALL_CONFIG_CHANGED");
      replace2(item.path, item.after);
      written.push(item);
    }
    write2(transaction, { ...plan, phase: "completed", backup });
    return { ...plan, status: "removed", backup, restartRequired: true };
  } catch (error) {
    let recoveryRequired = false;
    for (const item of written.reverse()) {
      if (!same2(item.after, bytesAt2(item.path))) {
        recoveryRequired = true;
        continue;
      }
      try {
        if (item.before) replace2(item.path, item.before);
        else unlinkSync11(item.path);
      } catch {
        recoveryRequired = true;
      }
    }
    if (moved) {
      if (existsSync16(target)) recoveryRequired = true;
      else
        try {
          renameSync10(join20(backup, "expert"), target);
        } catch {
          recoveryRequired = true;
        }
    }
    if (movedCache) {
      if (existsSync16(cache.target)) recoveryRequired = true;
      else
        try {
          renameSync10(join20(backup, "cache"), cache.target);
        } catch {
          recoveryRequired = true;
        }
    }
    if (existsSync16(transaction))
      write2(transaction, {
        ...plan,
        phase: "failed-preserved",
        backup,
        recoveryRequired,
        code: error.code || error.message
      });
    throw error;
  } finally {
    try {
      releaseCache?.();
    } finally {
      for (const lock of acquired.reverse()) {
        closeSync8(lock.fd);
        unlinkSync11(lock.path);
      }
    }
  }
}

// tools/v2/hosts/oneclick.mjs
var uuid = "[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}";
var validId = new RegExp(`^${uuid}$`);
function detectUserIds(configRoot) {
  noLinks2(configRoot);
  const ids = /* @__PURE__ */ new Set();
  const custom = join21(configRoot, "experts/custom");
  noLinks2(custom);
  for (const root of [configRoot, custom]) {
    if (!existsSync17(root)) continue;
    for (const entry of readdirSync7(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (validId.test(entry.name)) ids.add(entry.name);
      const user = new RegExp(`^user-(${uuid})-(?:personal|enterprise|team)$`).exec(
        entry.name
      );
      if (root === configRoot && user) ids.add(user[1]);
    }
  }
  return [...ids].sort();
}
function chooseUserId(ids, requested) {
  if (requested) {
    if (!validId.test(requested) || !ids.includes(requested))
      throw Error("WORKBUDDY_ACCOUNT_UNKNOWN");
    return requested;
  }
  if (ids.length === 0)
    throw Error("WORKBUDDY_ACCOUNT_REQUIRED: open WorkBuddy and sign in once");
  if (ids.length !== 1) throw Error("WORKBUDDY_ACCOUNT_SELECTION_REQUIRED");
  return ids[0];
}
function workBuddyRunning(app = process.env.ASAM_WORKBUDDY_APP) {
  if (process.platform === "win32") {
    const result = loggedSpawnSync(
      "tasklist.exe",
      ["/FI", "IMAGENAME eq WorkBuddy.exe", "/FO", "CSV", "/NH"],
      { encoding: "utf8", windowsHide: true }
    );
    if (result.error || result.status !== 0) throw Error("WORKBUDDY_PROCESS_CHECK_FAILED");
    return /^"WorkBuddy\.exe"/im.test(result.stdout);
  }
  if (process.platform === "darwin") {
    return macWorkBuddyRunning(app);
  }
  throw Error("ONECLICK_PLATFORM_UNSUPPORTED");
}
function preflight({
  base,
  configRoot,
  userId,
  app = process.env.ASAM_WORKBUDDY_APP,
  action = "install"
} = {}) {
  if (!["install", "uninstall"].includes(action)) throw Error("INVALID_INSTALL_ACTION");
  assertHostRuntime("workbuddy");
  if (!isAbsolute16(configRoot) || action === "install" && !isAbsolute16(base))
    throw Error("ABSOLUTE_PATH_REQUIRED");
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major !== 22 || minor < 19) throw Error("NODE_22_19_OR_LATER_REQUIRED");
  const executable = workBuddyExecutable(app);
  if (workBuddyRunning(app))
    throw Error("WORKBUDDY_RUNNING: fully exit WorkBuddy including its tray");
  if (action === "install") verify(base);
  noLinks2(configRoot);
  userId = chooseUserId(detectUserIds(configRoot), userId);
  accessSync2(configRoot, constants4.R_OK | constants4.W_OK);
  for (const path of [
    "asam-expert-install.lock",
    "mcp.json.asam-install.lock",
    "installation-staging/asam-ui-development"
  ]) {
    noLinks2(join21(configRoot, path));
    if (existsSync17(join21(configRoot, path)))
      throw Error("PREVIOUS_INSTALLATION_REQUIRES_RECOVERY");
  }
  if (action === "uninstall") {
    const plan = uninstallExpert({ configRoot, userId });
    return {
      status: "pass",
      action,
      workBuddy: executable,
      node: process.version,
      arch: process.arch,
      userId,
      configWritable: true,
      operation: plan.operation
    };
  }
  const expert2 = installExpert({ source: base, configRoot, userId });
  const mcp = installMcp({ base, configRoot });
  const fs = statfsSync(configRoot);
  const required = inventory(base).reduce((size, item) => size + statSync4(join21(base, item.path)).size, 0) * 2 + 16 * 1024 * 1024;
  if (fs.bavail * fs.bsize < required) throw Error("INSTALL_DISK_SPACE_REQUIRED");
  const git = loggedSpawnSync("git", ["--version"], {
    encoding: "utf8",
    timeout: 1e4,
    windowsHide: true
  });
  if (git.error || git.status !== 0 || !/^git version /m.test(git.stdout))
    throw Error("GIT_REQUIRED_FOR_OCR: install or enable Git, then run the same entry again");
  return {
    status: "pass",
    workBuddy: executable,
    node: process.version,
    arch: process.arch,
    userId,
    configWritable: true,
    availableBytes: fs.bavail * fs.bsize,
    requiredBytes: required,
    existingExpert: expert2.operation,
    mcp: mcp.operation || mcp.status,
    git: git.stdout.trim(),
    network: "downloaded only when pinned resources are missing"
  };
}
function runUninstall({
  configRoot = process.env.WORKBUDDY_CONFIG_DIR || join21(homedir10(), ".workbuddy"),
  userId
} = {}) {
  const checked = preflight({ configRoot, userId, action: "uninstall" });
  const output = join21(
    configRoot,
    "installation-receipts/asam-ui",
    (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-") + "-" + randomUUID13()
  );
  noLinks2(output);
  mkdirSync13(output, { recursive: true });
  const report = {
    schemaVersion: 1,
    action: "uninstall",
    startedAt: (/* @__PURE__ */ new Date()).toISOString(),
    preflight: checked,
    output
  };
  write2(join21(output, "UNINSTALLATION.json"), report);
  try {
    if (workBuddyRunning()) throw Error("WORKBUDDY_RESTARTED_DURING_PREPARATION");
    report.uninstall = uninstallExpert({ configRoot, userId: checked.userId, apply: true });
    const mcpPath = join21(configRoot, "mcp.json");
    if (existsSync17(report.uninstall.target) || existsSync17(mcpPath) && json2(mcpPath).mcpServers?.["asam-ui"] !== void 0)
      throw Error("UNINSTALL_VERIFICATION_FAILED");
    report.status = "pass";
  } catch (error) {
    report.status = "partial";
    report.code = error.code || error.message;
  }
  write2(join21(output, "UNINSTALLATION.json"), report);
  return report;
}
if (false) {
  try {
    const configRoot = process.env.WORKBUDDY_CONFIG_DIR || join21(homedir10(), ".workbuddy");
    const ids = detectUserIds(configRoot);
    let requested = process.env.ASAM_WORKBUDDY_USER_ID;
    if (!requested && ids.length > 1 && process.env.ASAM_INSTALL_NONINTERACTIVE !== "1") {
      console.log("\u68C0\u6D4B\u5230\u591A\u4E2A WorkBuddy \u7528\u6237\uFF0C\u8BF7\u9009\u62E9\u5F53\u524D\u8D26\u53F7\uFF1A");
      ids.forEach((id3, index) => console.log(`${index + 1}. ${id3}`));
      const prompt = createInterface({ input: process.stdin, output: process.stdout });
      try {
        requested = ids[Number(await prompt.question("\u8D26\u53F7\u7F16\u53F7\uFF1A")) - 1];
        if (!requested) throw Error("INVALID_ACCOUNT_SELECTION");
      } finally {
        prompt.close();
      }
    }
    const action = process.env.ASAM_INSTALL_ACTION || "install";
    if (!["install", "uninstall"].includes(action)) throw Error("INVALID_INSTALL_ACTION");
    const input = {
      base: resolve12(dirname14(fileURLToPath(import.meta.url)), "../../.."),
      configRoot,
      userId: requested,
      allowDownload: process.env.ASAM_INSTALL_ALLOW_DOWNLOAD !== "0"
    };
    if (action === "uninstall") {
      const report = runUninstall(input);
      console.log(
        report.status === "pass" ? "\u4E13\u5BB6\u53CA\u5BF9\u5E94 MCP \u5DF2\u5378\u8F7D\uFF1B\u5907\u4EFD\u3001\u5171\u4EAB\u8FD0\u884C\u65F6\u548C OCR \u7F13\u5B58\u5DF2\u4FDD\u7559\u3002\u53EF\u518D\u6B21\u8FD0\u884C\u672C\u5165\u53E3\u9009\u62E9 1 \u91CD\u65B0\u5B89\u88C5\u3002" : "\u5378\u8F7D\u672A\u5B8C\u6210\uFF0C\u8BF7\u67E5\u770B\u65E5\u5FD7\u5E76\u4FDD\u7559\u73B0\u573A\u3002"
      );
      console.log(`\u7ED3\u679C\uFF1A${join21(report.output, "UNINSTALLATION.json")}`);
      if (report.status !== "pass")
        console.error(
          installerMessage(
            report.code || report.uninstall?.code || "UNINSTALL_VERIFICATION_FAILED"
          )
        );
      process.exitCode = report.status === "pass" ? 0 : 2;
    } else {
      const report = await runOneClick(input);
      let message = "\u524D\u7F6E\u51C6\u5907\u6216\u81EA\u68C0\u5B58\u5728\u5F85\u5904\u7406\u9879\uFF0C\u67E5\u770B\u65E5\u5FD7\u540E\u91CD\u65B0\u53CC\u51FB\u540C\u4E00\u5165\u53E3\u5373\u53EF\u91CD\u8BD5\u3002";
      if (report.install)
        message = "\u4E13\u5BB6\u5DF2\u90E8\u7F72\uFF0C\u4F46\u81EA\u68C0\u5B58\u5728\u5F85\u5904\u7406\u9879\u3002\u67E5\u770B\u65E5\u5FD7\u540E\u91CD\u65B0\u53CC\u51FB\u540C\u4E00\u5165\u53E3\u5373\u53EF\u91CD\u8BD5\u3002";
      if (report.status === "pass")
        message = "\u5B89\u88C5\u4E0E MCP/OCR \u81EA\u68C0\u5B8C\u6210\u3002\u73B0\u5728\u53EF\u6253\u5F00 WorkBuddy\uFF1B\u5982\u63D0\u793A\u4FE1\u4EFB\uFF0C\u8BF7\u672C\u4EBA\u786E\u8BA4\u3002";
      console.log(message);
      if (report.status !== "pass" && report.ocr?.download)
        console.error(ocrDownloadMessage(report.ocr));
      if (report.status !== "pass")
        console.error(
          installerMessage(report.code || report.ocr?.code || "OCR_SELF_TEST_FAILED")
        );
      console.log(`\u7ED3\u679C\uFF1A${join21(report.output, "INSTALLATION.json")}`);
      process.exitCode = report.status === "pass" ? 0 : 2;
    }
  } catch (error) {
    console.error(installerMessage(error));
    process.exitCode = 2;
  }
}

// tools/v2/hosts/online-install.mjs
var agentNames = { codex: "Codex", workbuddy: "WorkBuddy", harness: "DeepSeek Harness" };
var harnessDesktopQuit = process.platform === "darwin" ? "\u8BF7\u4ECE\u5E94\u7528\u83DC\u5355\u5B8C\u5168\u9000\u51FA DeepSeek Harness" : "\u8BF7\u4ECE\u6258\u76D8\u5B8C\u5168\u9000\u51FA DeepSeek Harness";
var harnessDesktopSteps = `\u9996\u6B21\u4F7F\u7528\u8BF7\u5148\u6253\u5F00 DeepSeek Harness \u4E00\u6B21\u3002${harnessDesktopQuit}\uFF0C\u56DE\u5230\u5B89\u88C5\u5668\u7EE7\u7EED\u3002`;
async function selectHarness({ input, detected, home, action, ask, signal, progress }) {
  if (action === "cancel") return;
  let profile = input.profile;
  const interactive = !profile;
  if (interactive) {
    const choice = await ask(
      "\u8BF7\u9009\u62E9 DeepSeek Harness \u4E13\u5BB6\u7684\u5B89\u88C5\u76EE\u6807\uFF1A\n1. \u684C\u9762\u5E94\u7528\uFF08\u4F7F\u7528\u5185\u7F6E\u684C\u9762\u914D\u7F6E\uFF09\n2. \u547D\u4EE4\u884C\uFF08\u6307\u5B9A\u547D\u4EE4\u884C\u914D\u7F6E\u540D\u79F0\uFF09\n0. \u53D6\u6D88\uFF08\u9ED8\u8BA4\uFF09\n\u8BF7\u8F93\u5165\u7F16\u53F7\uFF1A"
    );
    if (choice === "0" || choice === "") return;
    if (choice === "1") profile = "desktop";
    else if (choice === "2") {
      profile = await ask("\u8BF7\u8F93\u5165 DeepSeek Harness \u547D\u4EE4\u884C\u914D\u7F6E\u540D\u79F0\uFF08\u7559\u7A7A\u53D6\u6D88\uFF09\uFF1A");
      if (!profile) return;
      if (profile.toLowerCase() === "desktop") throw Error("HARNESS_USE_DESKTOP_TARGET");
    } else throw Error("HARNESS_TARGET_UNSUPPORTED");
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(profile)) throw Error("HARNESS_PROFILE_REQUIRED");
  profile = normalizeHarnessProfile(profile);
  const desktop = profile === "desktop";
  const args = input["dsh-entry"] ? [resolve13(input["dsh-entry"])] : [];
  if (input["recover-harness-store"] && (!desktop || process.platform !== "darwin"))
    throw Error("HARNESS_STORE_RECOVERY_REQUIRES_MAC_DESKTOP_INSTALL");
  if (desktop && interactive && action !== "check") {
    let guidance = harnessDesktopSteps;
    for (; ; ) {
      const ready = await ask(
        `${guidance}
\u6309 Enter \u68C0\u67E5\u5E76\u7EE7\u7EED\uFF0C\u8F93\u5165 0 \u53D6\u6D88\uFF1A`,
        "harness-desktop-ready"
      );
      if (ready === "0") return;
      if (ready !== "") throw Error("HARNESS_TARGET_UNSUPPORTED");
      const command2 = input["dsh-command"] || detectDesktopLauncher();
      if (!command2) {
        guidance = "\u5C1A\u672A\u627E\u5230 DeepSeek Harness \u684C\u9762\u5E94\u7528\u3002\u8BF7\u786E\u8BA4\u5DF2\u5B89\u88C5\uFF0C\u518D\u68C0\u67E5\u4E00\u6B21\u3002";
        continue;
      }
      const launcher2 = { command: command2, args };
      try {
        progress("harness-desktop-check", "\u6B63\u5728\u6838\u5BF9 DeepSeek Harness \u684C\u9762\u5E94\u7528\u72B6\u6001\u2026");
        assertHarnessDesktopInitialized(home);
        await requireDesktopClosed(launcher2, signal);
        return { profile, launcher: launcher2 };
      } catch (error) {
        if (error.message === "HARNESS_DESKTOP_INITIALIZATION_REQUIRED")
          guidance = `\u684C\u9762\u914D\u7F6E\u5C1A\u672A\u521D\u59CB\u5316\u3002${harnessDesktopSteps}`;
        else if (error.message === "HARNESS_DESKTOP_CLOSE_REQUIRED")
          guidance = `DeepSeek Harness \u4ECD\u5728\u8FD0\u884C\u3002${harnessDesktopQuit}\uFF0C\u518D\u68C0\u67E5\u4E00\u6B21\u3002`;
        else throw error;
      }
    }
  }
  const command = input["dsh-command"] || (desktop ? detected.harnessDesktop : detected.harness);
  const selectedCommand = command || await ask("\u8BF7\u8F93\u5165 DeepSeek Harness \u539F\u751F dsh \u7684\u7EDD\u5BF9\u8DEF\u5F84\uFF08\u7559\u7A7A\u53D6\u6D88\uFF09\uFF1A");
  if (!selectedCommand) return;
  if (!isAbsolute17(selectedCommand)) throw Error("HARNESS_COMMAND_REQUIRED");
  const launcher = { command: selectedCommand, args };
  if (desktop) {
    progress("harness-desktop-check", "\u6B63\u5728\u6838\u5BF9 DeepSeek Harness \u684C\u9762\u5E94\u7528\u72B6\u6001\u2026");
    assertHarnessDesktopInitialized(home);
    if (action !== "check") await requireDesktopClosed(launcher, signal);
  }
  return { profile, launcher };
}
function options(argv) {
  const parsed = {};
  const boolean = /* @__PURE__ */ new Set(["allow-http-test", "recover-harness-store"]);
  const allowed = /* @__PURE__ */ new Set([
    "manifest",
    "public-key-file",
    "host",
    "action",
    "codex-binary",
    "workbuddy-app",
    "config-root",
    "user-id",
    "dsh-command",
    "dsh-entry",
    "dsh-home",
    "profile",
    "state-root",
    "offline-dir",
    ...boolean
  ]);
  for (let index = 0; index < argv.length; index++) {
    const name2 = argv[index].replace(/^--/, "");
    if (!argv[index].startsWith("--") || !allowed.has(name2) || parsed[name2] !== void 0)
      throw Error("INSTALL_OPTION_UNSUPPORTED");
    if (boolean.has(name2)) parsed[name2] = true;
    else {
      const value = argv[++index];
      if (!value || value.startsWith("--"))
        throw Error(`INSTALL_OPTION_VALUE_REQUIRED: ${name2}`);
      parsed[name2] = value;
    }
  }
  return parsed;
}
function findCommand(name2) {
  const result = loggedSpawnSync(process.platform === "win32" ? "where.exe" : "which", [name2], {
    encoding: "utf8",
    timeout: 1e4,
    windowsHide: true
  });
  return result.status === 0 ? result.stdout.split(/\r?\n/).find(
    (path) => path && isAbsolute17(path) && (process.platform !== "win32" || /\.(exe|cmd|bat)$/i.test(path))
  ) : void 0;
}
function detectCodexBinary() {
  const command = findCommand("codex") || (process.platform === "darwin" ? detectMacCodex() : void 0);
  if (!command || process.platform !== "win32" || /\.exe$/i.test(command)) return command;
  const pnpm = findCommand("pnpm");
  const roots = [];
  if (pnpm && !/["%&|<>^!\r\n]/.test(pnpm)) {
    const result = loggedSpawnSync(
      process.env.ComSpec || "cmd.exe",
      ["/d", "/s", "/c", `""${pnpm}" root -g"`],
      { encoding: "utf8", timeout: 1e4, windowsHide: true, windowsVerbatimArguments: true }
    );
    const global = result.stdout?.trim();
    if (result.status === 0 && isAbsolute17(global) && existsSync18(global)) {
      roots.push(join22(global, "@openai/codex"), join22(global, "node_modules/@openai/codex"));
      for (const entry of readdirSync8(global, { withFileTypes: true }).slice(0, 100))
        if (entry.isDirectory())
          roots.push(join22(global, entry.name, "node_modules/@openai/codex"));
    }
  }
  const triples = { x64: "x86_64-pc-windows-msvc", arm64: "aarch64-pc-windows-msvc" };
  const nativeIn = (root) => {
    if (!existsSync18(join22(root, "package.json"))) return void 0;
    root = realpathSync8(root);
    let vendor = join22(root, "vendor");
    try {
      const require2 = createRequire(join22(root, "package.json"));
      vendor = join22(
        dirname15(require2.resolve(`@openai/codex-win32-${process.arch}/package.json`)),
        "vendor"
      );
    } catch {
    }
    const native3 = join22(vendor, triples[process.arch] || "unsupported", "bin/codex.exe");
    return existsSync18(native3) ? native3 : void 0;
  };
  const installed = [
    ...new Set(
      roots.filter((root) => existsSync18(join22(root, "package.json"))).map(nativeIn).filter(Boolean).map((path) => realpathSync8(path))
    )
  ];
  if (installed.length === 1) return installed[0];
  if (installed.length > 1) return void 0;
  return nativeIn(join22(dirname15(command), "node_modules/@openai/codex"));
}
function extract(archive, directory) {
  const tar = process.platform === "win32" && process.env.SystemRoot ? join22(process.env.SystemRoot, "System32/tar.exe") : "tar";
  const invoke = (args) => {
    const result = loggedSpawnSync(tar, args, {
      encoding: "utf8",
      timeout: 6e4,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024
    });
    if (result.error?.code === "ENOENT")
      throw Error("INSTALL_ARCHIVE_TAR_REQUIRED", { cause: result.error });
    if (result.error || result.status !== 0)
      throw Error(`INSTALL_ARCHIVE_FAILED: ${result.error?.message || result.stderr}`);
    return result.stdout;
  };
  const names = invoke(["-tzf", archive]).split(/\r?\n/).filter(Boolean);
  if (!names.length || names.some(
    (name2) => !name2.startsWith("package/") || name2.includes("\\") || name2.split("/").some((part) => part === ".." || part === ".")
  ) || /^[lh]/m.test(invoke(["-tvzf", archive])))
    throw Error("INSTALL_ARCHIVE_PATH_UNSUPPORTED");
  mkdirSync14(directory);
  invoke(["-xzf", archive, "-C", directory, "--no-same-owner", "--no-same-permissions"]);
  return join22(directory, "package");
}
async function checkWorkBuddyInstallation({ source, configRoot, loadSource }) {
  const installed = join22(
    configRoot,
    "plugins/marketplaces/my-experts/plugins/asam-ui-development"
  );
  if (!existsSync18(installed)) return { status: "absent" };
  source ??= await loadSource();
  const { verify: verify2 } = await import(pathToFileURL3(join22(source, "tools/v2/hosts/lifecycle.mjs")));
  if (loadSource && verify2(source).host !== "workbuddy")
    throw Error("INSTALL_HOST_PACKAGE_MISMATCH");
  if (verify2(installed).host !== "workbuddy") throw Error("WORKBUDDY_PACKAGE_REQUIRED");
  const state = await managedWorkBuddyService({ source, configRoot });
  if (!state)
    return {
      status: "partial",
      host: "workbuddy",
      reason: "WORKBUDDY_MCP_CONFIGURATION_REQUIRED",
      hostUsability: "\u4E13\u5BB6\u6587\u4EF6\u5DF2\u5B58\u5728\uFF0CMCP \u914D\u7F6E\u5C1A\u672A\u5C31\u7EEA\uFF1B\u8BF7\u901A\u8FC7\u5B89\u88C5\u6D41\u7A0B\u6838\u5BF9\u3002"
    };
  if (!isDeepStrictEqual4(state.core, state.expected)) throw Error("ASAM_MCP_ENTRY_CONFLICT");
  const cache = planWorkBuddyCache({ source, configRoot, readOnly: true, action: "register" });
  if (!cache.same || [cache, ...cache.registration].some((file2) => file2.before !== file2.after))
    return {
      status: "partial",
      host: "workbuddy",
      reason: "WORKBUDDY_CACHE_UPDATE_REQUIRED",
      runtimeCache: cache.target,
      hostUsability: "\u8FD0\u884C\u7F13\u5B58\u4E0E\u76EE\u6807\u5305\u4E0D\u4E00\u81F4\uFF0C\u8BF7\u901A\u8FC7\u5347\u7EA7\u6D41\u7A0B\u66F4\u65B0\u540E\u91CD\u542F WorkBuddy\u3002"
    };
  return {
    status: "files-present",
    host: "workbuddy",
    version: packageVersion(installed, "workbuddy"),
    mcpConfiguration: "matched",
    hostUsability: "pending-real-host-check"
  };
}
async function runOnlineInstall(argv = process.argv.slice(2), interaction = {}) {
  interaction.onProgress?.({ phase: "downloads-location", message: "\u6B63\u5728\u5B9A\u4F4D\u5B89\u88C5\u5668\u4E0B\u8F7D\u76EE\u5F55\u2026" });
  const downloads = installerDownloads();
  const stage = createInstallerLogStage(downloads);
  const log = installationLog(stage);
  return log.run(async () => {
    log.record({
      phase: "start",
      node: process.version,
      platform: process.platform,
      arch: process.arch
    });
    try {
      return await executeOnlineInstall(argv, log, stage, downloads, interaction);
    } catch (error) {
      log.record({ phase: "finished", status: "failed", exitCode: 2, error: error.stack });
      if (!existsSync18(join22(stage, "INSTALLATION.json")))
        log.writeReceipt({ status: "fail", error: error.stack });
      console.error(`\u8BE6\u60C5\uFF1A${join22(stage, "INSTALLATION.json")}`);
      error.message = log.clean(error.message);
      throw error;
    }
  });
}
async function executeOnlineInstall(argv, log, stage, downloads, interaction) {
  const { ask: askTerminal, signal: terminalSignal, onProgress, onIdle } = interaction;
  const progress = (phase, message) => onProgress?.({ phase, message });
  const input = options(argv);
  for (const [name2, value] of Object.entries(input)) {
    if (typeof value !== "string" || ["host", "action", "profile", "user-id"].includes(name2))
      continue;
    if (name2 === "manifest") {
      if (/^https?:\/\//i.test(value) && URL.canParse(value)) log.alias(value, name2);
    } else {
      const path = resolve13(value);
      if (path !== "/") log.alias(path, name2);
    }
  }
  log.record({
    phase: "input",
    host: input.host,
    action: input.action,
    profile: input.profile,
    optionSources: Object.fromEntries(Object.keys(input).map((name2) => [name2, "explicit"]))
  });
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major !== 22 || minor < 19) throw Error("ASAM_NODE22_REQUIRED");
  if (!input.manifest && !input["offline-dir"] || !input["public-key-file"])
    throw Error("SIGNED_RELEASE_INPUT_REQUIRED");
  const publicKey = readFileSync17(resolve13(input["public-key-file"]), "utf8");
  const allowHttp = input["allow-http-test"] === true;
  const controller = new AbortController();
  const signal = terminalSignal ? AbortSignal.any([controller.signal, terminalSignal]) : controller.signal;
  const checkCancellation = async () => {
    if (terminalSignal) await yieldToTerminal();
    signal.throwIfAborted();
  };
  const cancel = () => controller.abort(Error("INSTALL_CANCELLED"));
  process.once("SIGINT", cancel);
  process.once("SIGTERM", cancel);
  let host = input.host, action = input.action;
  let readline, workStage;
  const receipt = { schemaVersion: 1, startedAt: (/* @__PURE__ */ new Date()).toISOString(), status: "running" };
  const ask = async (prompt, menu) => {
    signal.throwIfAborted();
    if (menu) log.record({ phase: "awaiting-input", host, menu });
    if (askTerminal) return askTerminal(prompt);
    if (!process.stdin.isTTY)
      throw Error(
        "INSTALL_SELECTION_REQUIRED: \u8BF7\u901A\u8FC7 --host \u4E0E --action \u6307\u5B9A Agent \u5DE5\u5177\u53CA\u64CD\u4F5C\u3002"
      );
    readline ??= createInterface2({ input: process.stdin, output: process.stdout });
    return (await readline.question(prompt, { signal })).trim();
  };
  try {
    progress("tool-discovery", "\u6B63\u5728\u67E5\u627E\u5DF2\u5B89\u88C5\u7684 Agent \u5DE5\u5177\u2026");
    const detected = {
      codex: detectCodexBinary(),
      workbuddy: existsSync18(join22(homedir11(), ".workbuddy")) ? "\u5DF2\u53D1\u73B0\u914D\u7F6E\uFF0C\u8BF7\u6838\u5BF9\u5F53\u524D\u767B\u5F55\u8D26\u6237" : void 0,
      harness: findCommand("dsh"),
      harnessDesktop: detectDesktopLauncher()
    };
    if (!host) {
      console.log("ASAM UI \u5F00\u53D1\u4E13\u5BB6\u5B89\u88C5");
      host = { 1: "codex", 2: "workbuddy", 3: "harness" }[await ask(
        [
          "\u8BF7\u9009\u62E9\u8981\u63A5\u5165\u7684 Agent \u5DE5\u5177\uFF1A",
          "1. Codex",
          "2. WorkBuddy",
          "3. DeepSeek Harness",
          "\u8BF7\u8F93\u5165\u7F16\u53F7\uFF081-3\uFF09\uFF1A"
        ].join("\n")
      )];
    }
    if (!["codex", "workbuddy", "harness"].includes(host))
      throw Error("INSTALL_HOST_UNSUPPORTED");
    if (input["recover-harness-store"] && host !== "harness")
      throw Error("HARNESS_STORE_RECOVERY_REQUIRES_MAC_DESKTOP_INSTALL");
    if (action && !["install", "update", "check", "uninstall", "cancel"].includes(action))
      throw Error("INSTALL_ACTION_UNSUPPORTED");
    Object.assign(receipt, { stage, host });
    const agent = agentNames[host];
    console.log(`\u4E0B\u8F7D\u76EE\u5F55\uFF1A${downloads}`);
    const dshHome = resolve13(
      input["dsh-home"] || process.env.DSH_HOME || join22(homedir11(), ".dsh")
    );
    let harness;
    if (host === "harness") {
      harness = await selectHarness({
        input,
        detected,
        home: dshHome,
        action,
        ask,
        signal,
        progress
      });
      if (!harness) {
        Object.assign(receipt, {
          status: "cancelled",
          action: "cancel",
          report: { status: "cancelled" }
        });
        log.record({ phase: "finished", status: "cancelled", exitCode: 0 });
        log.writeReceipt(receipt);
        console.log(`\u5DF2\u53D6\u6D88 ${agent} \u4E13\u5BB6\u64CD\u4F5C\u3002`);
        return receipt.report;
      }
    }
    const releaseUrl = input.manifest;
    progress("manifest-verification", "\u6B63\u5728\u8BFB\u53D6\u5E76\u6821\u9A8C\u53D1\u884C\u6E05\u5355\u2026");
    const release = await log.step(
      "manifest-verification",
      async () => input["offline-dir"] ? await loadLocalRelease({
        directory: resolve13(input["offline-dir"]),
        publicKey,
        allowHttp
      }) : await loadRelease({
        url: releaseUrl,
        publicKey,
        allowHttp,
        signal,
        stage,
        onProgress
      })
    );
    const artifact = selectArtifact(release.manifest, host);
    Object.assign(receipt, {
      release: release.manifest.release,
      manifestSHA256: release.sha256,
      artifactSHA256: artifact.sha256
    });
    if (artifact.format !== "tar.gz") throw Error("INSTALL_ARCHIVE_FORMAT_UNSUPPORTED");
    if (!onProgress) console.log(`\u6B63\u5728\u6838\u5BF9 ${agent} \u7684\u5DF2\u5B89\u88C5\u4E13\u5BB6\u7248\u672C\u2026`);
    const declaredVersion = expertVersion(release.manifest.productVersion);
    let archive, source;
    const loadPayload = async () => {
      if (source) return source;
      progress("package-cache", `\u6B63\u5728\u6838\u5BF9 ${agent} \u5B89\u88C5\u5305\u7684\u672C\u5730\u7F13\u5B58\u2026`);
      if (!onProgress) console.log(`\u6B63\u5728\u8BFB\u53D6 ${agent} \u5B89\u88C5\u5305\u2026`);
      const archivePath = downloadFilePath(basename8(new URL(artifact.url).pathname), {
        sha256: artifact.sha256,
        bytes: artifact.bytes,
        reuseByContent: true
      });
      archive = await log.step(
        "artifact-verification",
        async () => input["offline-dir"] ? await copyLocalArtifact(
          artifact,
          resolve13(input["offline-dir"]),
          archivePath,
          {
            stage,
            onProgress
          }
        ) : await downloadArtifact(artifact, archivePath, {
          allowHttp,
          signal,
          stage,
          onProgress
        })
      );
      await checkCancellation();
      const tempRoot = process.platform === "darwin" ? realpathSync8(tmpdir4()) : tmpdir4();
      workStage = mkdtempSync4(join22(tempRoot, "asam-expert-work-"));
      progress("extract", `\u6B63\u5728\u89E3\u5305\u5E76\u68C0\u67E5 ${agent} \u5B89\u88C5\u5305\u2026`);
      source = await log.step("extract", () => extract(archive, join22(workStage, "unpacked")));
      await checkCancellation();
      if (declaredVersion && packageVersion(source, host) !== declaredVersion)
        throw Error("RELEASE_PACKAGE_VERSION_MISMATCH");
      return source;
    };
    log.record({
      phase: "release",
      release: release.manifest.release,
      manifestSHA256: release.sha256,
      artifactSHA256: artifact.sha256
    });
    const configRoot = resolve13(
      input["config-root"] || (host === "codex" ? process.env.CODEX_HOME || join22(homedir11(), ".codex") : process.env.WORKBUDDY_CONFIG_DIR || join22(homedir11(), ".workbuddy"))
    );
    const codexBinary = input["codex-binary"] || process.env.ASAM_CODEX_BINARY || detected.codex;
    if (!["check", "cancel"].includes(action) && !(host === "codex" && action === "uninstall")) {
      progress("installed-version", `\u6B63\u5728\u8BFB\u53D6 ${agent} \u63D2\u4EF6\u767B\u8BB0\u5E76\u6838\u5BF9\u7248\u672C\u2026`);
      let codexInstalled = [];
      if (host === "codex" && existsSync18(configRoot)) {
        if (!codexBinary) throw Error("CODEX_CLI_REQUIRED");
        const listed = loggedSpawnSync(
          codexBinary,
          ["plugin", "list", "--marketplace", "asam-ui-local", "--json"],
          {
            env: { ...process.env, CODEX_HOME: configRoot },
            encoding: "utf8",
            timeout: 3e4,
            windowsHide: true
          }
        );
        if (listed.error || listed.status !== 0) throw Error("CODEX_CHECK_FAILED");
        codexInstalled = JSON.parse(listed.stdout).installed;
        if (!Array.isArray(codexInstalled)) throw Error("CODEX_CLI_RESPONSE_UNSUPPORTED");
      }
      const current = installedExpert({
        host,
        configRoot,
        home: dshHome,
        profile: harness?.profile,
        codexInstalled
      });
      const targetVersion = declaredVersion;
      action = await chooseExpertAction({
        current,
        targetVersion,
        requested: action,
        ask: (prompt) => ask(prompt, "expert-action"),
        expertLabel: `${agent} \u4E13\u5BB6`,
        actionPrompt: process.platform === "win32" ? `\u8BF7\u8F93\u5165 ${agent} \u4E13\u5BB6\u64CD\u4F5C\u7F16\u53F7\uFF1A` : void 0
      });
      Object.assign(receipt, { installedVersion: current.version, targetVersion });
    }
    if (action === "cancel") {
      onIdle?.();
      Object.assign(receipt, {
        status: "cancelled",
        action,
        report: { status: "cancelled" }
      });
      log.record({ phase: "finished", status: "cancelled", exitCode: 0 });
      log.writeReceipt(receipt);
      console.log(`\u5DF2\u53D6\u6D88 ${agent} \u4E13\u5BB6\u64CD\u4F5C\uFF0C\u73B0\u6709\u5B89\u88C5\u548C\u914D\u7F6E\u4FDD\u6301\u539F\u72B6\u3002`);
      return receipt.report;
    }
    Object.assign(receipt, { action });
    log.record({ phase: "selection", host, action });
    log.alias(configRoot, "config-root");
    log.alias(dshHome, "dsh-home");
    const observedPaths = host === "harness" ? { home: dshHome, profile: join22(dshHome, "profiles", harness.profile) } : {
      configRoot,
      state: join22(
        configRoot,
        host === "codex" ? "asam-ui/installer-state.json" : "plugins/marketplaces/my-experts/plugins/asam-ui-development"
      )
    };
    const before = log.snapshot(observedPaths);
    log.record({
      phase: "before",
      target: observedPaths,
      profile: harness?.profile,
      source: input["config-root"] || input["dsh-home"] ? "explicit" : "environment-or-default",
      state: before
    });
    let report;
    try {
      await log.step("host-operation", async () => {
        await checkCancellation();
        if (action === "update" && !declaredVersion) {
          const targetVersion = packageVersion(await loadPayload(), host);
          receipt.targetVersion = targetVersion;
          if (compareExpertVersions(receipt.installedVersion, targetVersion) === 1)
            throw Error("EXPERT_DOWNGRADE_UNSUPPORTED");
        }
        const showAction = () => progress(
          "host-operation",
          `\u6B63\u5728${{ install: "\u5B89\u88C5", update: "\u5347\u7EA7", uninstall: "\u5378\u8F7D", check: "\u68C0\u67E5" }[action]} ${agent} \u4E13\u5BB6\u2026`
        );
        if (host === "harness") {
          if (action === "install" || action === "update") await loadPayload();
          showAction();
          const { profile, launcher } = harness;
          report = await runHarnessInstall({
            recoverStore: input["recover-harness-store"] === true,
            launcher,
            home: dshHome,
            profile,
            source,
            archive,
            node22: realpathSync8(process.execPath),
            findPreviousState: input["state-root"] === void 0,
            stateRoot: resolve13(
              input["state-root"] || join22(homedir11(), ".asam-ui/harness")
            ),
            action,
            signal,
            onStage: onProgress,
            onProgress: (text) => process.stderr.write(text)
          });
        } else if (host === "workbuddy" && action === "check") {
          showAction();
          report = await checkWorkBuddyInstallation({
            configRoot,
            loadSource: loadPayload
          });
        } else {
          let tools;
          if (action === "install" || action === "update") {
            tools = join22(await loadPayload(), "tools/v2/hosts");
            progress("package-ownership", `\u6B63\u5728\u6838\u5BF9 ${agent} \u5B89\u88C5\u5305\u7684\u5185\u5BB9\u548C\u5F52\u5C5E\u2026`);
            const { verify: verify2 } = await import(pathToFileURL3(join22(tools, "lifecycle.mjs")));
            if (verify2(source).host !== host)
              throw Error("INSTALL_HOST_PACKAGE_MISMATCH");
          }
          await checkCancellation();
          showAction();
          if (host === "codex") {
            const binary = codexBinary;
            if (!binary) throw Error("CODEX_CLI_REQUIRED");
            if (action === "check") {
              const config = resolve13(
                input["config-root"] || process.env.CODEX_HOME || join22(homedir11(), ".codex")
              );
              const statePath = join22(config, "asam-ui/installer-state.json");
              if (!existsSync18(config)) report = { status: "absent" };
              else {
                const listed = loggedSpawnSync(
                  binary,
                  ["plugin", "list", "--marketplace", "asam-ui-local", "--json"],
                  {
                    env: { ...process.env, CODEX_HOME: config },
                    encoding: "utf8",
                    timeout: 3e4,
                    windowsHide: true
                  }
                );
                if (listed.error || listed.status !== 0)
                  throw Error(
                    `CODEX_CHECK_FAILED: ${listed.error?.message || listed.stderr}`
                  );
                const installed = JSON.parse(listed.stdout).installed;
                if (!Array.isArray(installed))
                  throw Error("CODEX_CLI_RESPONSE_UNSUPPORTED");
                const selected = installed.filter(
                  (entry) => entry.pluginId === "asam-ui-development@asam-ui-local"
                );
                if (selected.length > 1)
                  throw Error("CODEX_MULTIPLE_INSTALLATIONS");
                if (!selected.length) report = { status: "absent" };
                else if (!existsSync18(statePath))
                  report = {
                    status: "unmanaged-preserved",
                    hostUsability: "requires-source-review"
                  };
                else {
                  const state = JSON.parse(readFileSync17(statePath, "utf8"));
                  if (state.schemaVersion !== 1 || state.owner !== "asam-ui-development" || typeof state.root !== "string" || !isAbsolute17(state.root) || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(
                    selected[0].version || ""
                  ) || selected[0].version !== state.version)
                    throw Error("CODEX_INSTALLED_STATE_CONFLICT");
                  const rel = relative6(
                    join22(config, "asam-ui/marketplaces"),
                    state.root
                  );
                  if (!rel || isAbsolute17(rel) || rel === ".." || rel.startsWith(`..${sep5}`))
                    throw Error("CODEX_INSTALLED_SOURCE_CONFLICT");
                  const source2 = await loadPayload();
                  const { verify: verify2 } = await import(pathToFileURL3(join22(source2, "tools/v2/hosts/lifecycle.mjs")));
                  if (verify2(source2).host !== "codex")
                    throw Error("INSTALL_HOST_PACKAGE_MISMATCH");
                  verify2(join22(state.root, "codex/asam-ui-development"));
                  verify2(
                    join22(
                      config,
                      "plugins/cache/asam-ui-local/asam-ui-development",
                      selected[0].version
                    )
                  );
                  const expectedOwnership = state.ownershipSHA256;
                  for (const base of [
                    join22(state.root, "codex/asam-ui-development"),
                    join22(
                      config,
                      "plugins/cache/asam-ui-local/asam-ui-development",
                      selected[0].version
                    )
                  ])
                    if (createHash9("sha256").update(readFileSync17(join22(base, "ownership.json"))).digest("hex") !== expectedOwnership)
                      throw Error("CODEX_INSTALLED_SOURCE_CONFLICT");
                  if (selected[0].version !== state.version)
                    throw Error("CODEX_INSTALLED_STATE_CONFLICT");
                  report = {
                    status: selected[0].enabled ? "registered" : "disabled",
                    version: state.version,
                    hostUsability: "pending-real-host-check"
                  };
                }
              }
            } else {
              const runCodexOneClick2 = action === "uninstall" ? runCodexOneClick : (await import(pathToFileURL3(join22(tools, "codex-oneclick.mjs")))).runCodexOneClick;
              report = await runCodexOneClick2({
                source,
                binary: resolve13(binary),
                codexHome: input["config-root"] ? resolve13(input["config-root"]) : void 0,
                action: action === "uninstall" ? "uninstall" : "install",
                signal
              });
            }
          } else {
            const configRoot2 = resolve13(
              input["config-root"] || process.env.WORKBUDDY_CONFIG_DIR || join22(homedir11(), ".workbuddy")
            );
            const userId = chooseUserId(detectUserIds(configRoot2), input["user-id"]);
            log.alias(userId, "user-id");
            let app = input["workbuddy-app"] || process.env.ASAM_WORKBUDDY_APP;
            if (!app) {
              const apps = findWorkBuddyApps();
              if (!apps.length)
                throw Error(
                  "WORKBUDDY_NOT_INSTALLED: \u8BF7\u786E\u8BA4\u80FD\u4ECE\u7CFB\u7EDF\u5E94\u7528\u83DC\u5355\u6253\u5F00 WorkBuddy\uFF0C\u767B\u5F55\u5E76\u5B8C\u5168\u9000\u51FA\u540E\u91CD\u8BD5\u3002"
                );
              app = apps[0];
              if (apps.length > 1) {
                const choices = apps.map((path, index) => `${index + 1}. ${path}`);
                const choice = await ask(
                  [
                    "\u68C0\u6D4B\u5230\u591A\u4E2A WorkBuddy \u5B89\u88C5\uFF0C\u8BF7\u9009\u62E9\uFF1A",
                    ...choices,
                    "\u8BF7\u8F93\u5165\u7F16\u53F7\uFF1A"
                  ].join("\n")
                );
                app = apps.find((_, index) => String(index + 1) === choice);
                if (!app)
                  throw Error(
                    "INVALID_WORKBUDDY_APP_SELECTION: \u8BF7\u9009\u62E9\u5217\u8868\u4E2D\u7684\u7F16\u53F7\u3002"
                  );
              }
            }
            workBuddyExecutable(app);
            log.alias(app, "workbuddy-app");
            const previousApp = process.env.ASAM_WORKBUDDY_APP;
            process.env.ASAM_WORKBUDDY_APP = app;
            try {
              const run2 = async (deployExpert) => {
                if (action === "uninstall") return runUninstall({ configRoot: configRoot2, userId });
                const { runOneClick } = await import(pathToFileURL3(join22(tools, "oneclick.mjs")));
                return runOneClick({ base: source, configRoot: configRoot2, userId, signal, deployExpert });
              };
              if (["update", "uninstall"].includes(action)) {
                if (workBuddyRunning()) throw Error("WORKBUDDY_RUNNING");
                report = await upgradeWorkBuddy({
                  source,
                  configRoot: configRoot2,
                  userId,
                  action,
                  run: run2
                });
              } else report = await run2();
            } finally {
              if (previousApp === void 0) delete process.env.ASAM_WORKBUDDY_APP;
              else process.env.ASAM_WORKBUDDY_APP = previousApp;
            }
          }
        }
      });
      await checkCancellation();
    } finally {
      log.record({
        phase: "after",
        target: observedPaths,
        profile: harness?.profile,
        state: log.snapshot(observedPaths)
      });
    }
    onIdle?.();
    Object.assign(receipt, {
      status: ["partial", "fail"].includes(report.status) ? "partial" : "completed",
      report
    });
    log.record({
      phase: "finished",
      status: receipt.status,
      exitCode: receipt.status === "completed" ? 0 : 2
    });
    log.writeReceipt(receipt);
    const label = { install: "\u5B89\u88C5", update: "\u5347\u7EA7", uninstall: "\u5378\u8F7D", check: "\u68C0\u67E5" }[action];
    console.log(`${agent} \u4E13\u5BB6${label}${receipt.status === "partial" ? "\u672A\u5B8C\u6210" : "\u5B8C\u6210"}\u3002`);
    if (receipt.status === "partial") {
      const detail = installerReportMessage(report);
      if (detail) console.error(log.clean(detail));
      console.log(`\u8BE6\u60C5\uFF1A${join22(stage, "INSTALLATION.json")}`);
    } else if (["install", "update"].includes(action)) {
      if (harness && harness.profile !== "desktop")
        console.log(`\u8BF7\u4ECE DeepSeek Harness \u547D\u4EE4\u884C\u542F\u52A8\u914D\u7F6E ${harness.profile} \u4F7F\u7528\u4E13\u5BB6\u3002`);
      else console.log(`\u8BF7\u91CD\u65B0\u6253\u5F00 ${agent} \u4F7F\u7528\u4E13\u5BB6\u3002`);
    } else if (action === "uninstall" && harness?.profile === "desktop")
      console.log("\u8BF7\u91CD\u65B0\u6253\u5F00 DeepSeek Harness\uFF0C\u4F7F\u672C\u6B21\u53D8\u66F4\u751F\u6548\u3002");
    if (report.status === "partial" || report.status === "fail") process.exitCode = 2;
    return report;
  } catch (error) {
    Object.assign(receipt, { status: "fail", error: error.stack || error.message });
    log.writeReceipt(receipt);
    throw error;
  } finally {
    if (workStage) {
      progress("cleanup", "\u6B63\u5728\u6E05\u7406\u672C\u6B21\u5B89\u88C5\u7684\u4E34\u65F6\u6587\u4EF6\u2026");
      try {
        rmSync4(workStage, { recursive: true, force: true });
      } catch (error) {
        log.record({
          phase: "work-cleanup",
          status: "failed",
          path: workStage,
          error: error.message
        });
      }
    }
    onIdle?.();
    readline?.close();
    process.removeListener("SIGINT", cancel);
    process.removeListener("SIGTERM", cancel);
  }
}

// tools/v2/hosts/online-install-entry.mjs
import { isMainThread, parentPort, workerData } from "node:worker_threads";

// tools/v2/hosts/installer-terminal.mjs
import { createInterface as createInterface3, emitKeypressEvents } from "node:readline";
import { createInterface as createStreamInterface } from "node:readline/promises";
import { PassThrough } from "node:stream";
import { finished } from "node:stream/promises";
import { SHARE_ENV, Worker } from "node:worker_threads";
function terminalInput(onAnswer, onCancel) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== "function") return;
  const wasRaw = input.isRaw;
  let editor;
  const closePrompt = () => {
    editor?.close();
    editor = void 0;
  };
  const onKey = (text, key) => {
    if (key.ctrl && key.name === "c") onCancel();
    else editor?.write(text, key);
  };
  emitKeypressEvents(input);
  input.setRawMode(true);
  input.on("keypress", onKey);
  input.resume();
  return {
    ask(prompt) {
      const promptStart = prompt.lastIndexOf("\n") + 1;
      const question = prompt.slice(promptStart);
      editor = createInterface3({
        input: new PassThrough(),
        output: process.stdout.isTTY ? process.stdout : void 0,
        terminal: true,
        historySize: 0
      });
      editor.once("line", (answer) => {
        closePrompt();
        onAnswer(answer.trim());
      });
      editor.setPrompt(question);
      process.stdout.write(prompt);
    },
    closePrompt,
    close() {
      closePrompt();
      input.off("keypress", onKey);
      input.setRawMode(wasRaw);
      input.pause();
    }
  };
}
async function runWindowsInstaller(entry) {
  const progress = installerProgress({});
  const worker = new Worker(entry, {
    argv: process.argv.slice(2),
    workerData: { asamInstaller: true, interactive: Boolean(process.stdin.isTTY) },
    env: SHARE_ENV,
    stdout: true,
    stderr: true
  });
  let input;
  let cancelled = false;
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    input?.closePrompt();
    progress.clear();
    progress.writeStatus("\u6B63\u5728\u53D6\u6D88\uFF0C\u7B49\u5F85\u5F53\u524D\u64CD\u4F5C\u5B89\u5168\u7ED3\u675F\u2026");
    worker.postMessage({ type: "cancel" });
  };
  const answer = (text) => worker.postMessage({ type: "answer", text });
  let workerError;
  const ended = new Promise((resolve14) => {
    worker.once("error", (error) => {
      workerError = error;
    });
    worker.once("exit", resolve14);
  });
  try {
    input = terminalInput(answer, cancel);
    const question = !input && process.stdin.isTTY ? createStreamInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: false
    }) : void 0;
    worker.on("message", ({ type, event, prompt, at }) => {
      if (cancelled) return;
      if (type === "progress") progress.update(event);
      if (type === "clear") progress.clear(at);
      if (type === "ask") {
        progress.clear(at);
        progress.endOutputLine();
        if (input) input.ask(prompt);
        else if (question)
          void Promise.resolve(question.question(prompt)).then(answer, cancel);
      }
    });
    for (const [source, output] of [
      [worker.stdout, process.stdout],
      [worker.stderr, process.stderr]
    ]) {
      source.on("data", (chunk) => progress.writeOutput(output, chunk));
    }
    process.on("SIGINT", cancel);
    process.on("SIGTERM", cancel);
    try {
      const [code] = await Promise.all([
        ended,
        finished(worker.stdout, { cleanup: true }),
        finished(worker.stderr, { cleanup: true })
      ]);
      if (workerError) throw workerError;
      return code;
    } finally {
      if (!input) question?.close();
    }
  } finally {
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
    input?.close();
    progress.close();
  }
}

// tools/v2/hosts/online-install-entry.mjs
try {
  if (process.platform === "win32" && isMainThread) {
    process.exitCode = await runWindowsInstaller(new URL(import.meta.url));
  } else if (workerData?.asamInstaller) {
    const controller = new AbortController();
    const onProgress = (event) => parentPort.postMessage(
      event.endedAt === void 0 ? { type: "progress", event: { startedAt: Date.now(), ...event } } : { type: "clear", at: event.endedAt }
    );
    parentPort.on("message", ({ type }) => {
      if (type === "cancel") controller.abort(Error("INSTALL_CANCELLED"));
    });
    const ask = workerData.interactive ? (prompt) => new Promise((resolve14, reject) => {
      const signal = controller.signal;
      const cleanup = () => {
        signal.removeEventListener("abort", abort);
        parentPort.off("message", answer);
      };
      const abort = () => {
        cleanup();
        reject(signal.reason);
      };
      const answer = ({ type, text }) => {
        if (type !== "answer") return;
        cleanup();
        resolve14(text);
      };
      signal.throwIfAborted();
      signal.addEventListener("abort", abort, { once: true });
      parentPort.on("message", answer);
      parentPort.postMessage({ type: "ask", prompt, at: Date.now() });
    }) : void 0;
    installerProgressEvents.subscribe(onProgress);
    try {
      await runOnlineInstall(void 0, {
        ask,
        signal: controller.signal,
        onProgress,
        onIdle: () => parentPort.postMessage({ type: "clear", at: Date.now() })
      });
    } finally {
      installerProgressEvents.unsubscribe(onProgress);
      parentPort.close();
    }
  } else await runOnlineInstall();
} catch (error) {
  const messages = {
    INSTALL_HOST_UNSUPPORTED: "\u8BF7\u9009\u62E9\u5217\u8868\u4E2D\u7684 Agent \u5DE5\u5177\uFF081\u20133\uFF09\u3002",
    INSTALL_ACTION_UNSUPPORTED: "\u8BF7\u9009\u62E9\u5B89\u88C5\u3001\u5347\u7EA7\u3001\u5378\u8F7D\u6216\u53D6\u6D88\u3002",
    CODEX_CLI_REQUIRED: "\u8BF7\u5148\u5B89\u88C5\u652F\u6301\u63D2\u4EF6\u7BA1\u7406\u7684 Codex\uFF0C\u7136\u540E\u91CD\u8BD5\u3002",
    WORKBUDDY_NOT_INSTALLED: "\u8BF7\u5148\u5B89\u88C5\u5E76\u767B\u5F55 WorkBuddy\uFF0C\u5B8C\u5168\u9000\u51FA\u540E\u91CD\u8BD5\u3002",
    WORKBUDDY_RUNNING: "\u8BF7\u5B8C\u5168\u9000\u51FA WorkBuddy\uFF08\u5305\u62EC\u6258\u76D8\uFF09\uFF0C\u7136\u540E\u91CD\u8BD5\u3002",
    WORKBUDDY_RESTARTED_DURING_PREPARATION: "\u8BF7\u5B8C\u5168\u9000\u51FA WorkBuddy\uFF08\u5305\u62EC\u6258\u76D8\uFF09\uFF0C\u7136\u540E\u91CD\u8BD5\u3002",
    HARNESS_STORE_RECOVERY_REQUIRES_MAC_DESKTOP_INSTALL: "\u6B64\u6062\u590D\u9009\u9879\u4EC5\u7528\u4E8E macOS \u4E0A\u7684 DeepSeek Harness \u684C\u9762\u5E94\u7528\u5B89\u88C5\u6216\u5347\u7EA7\u3002",
    ASAM_MCP_ENTRY_CONFLICT: "\u53D1\u73B0\u5DF2\u6709\u540C\u540D MCP \u914D\u7F6E\uFF0C\u5F52\u5C5E\u6216\u5185\u5BB9\u672A\u5339\u914D\uFF0C\u5DF2\u4FDD\u7559\u539F\u72B6\uFF1B\u8BF7\u5148\u6838\u5BF9\u73B0\u6709\u670D\u52A1\u3002",
    RELEASE_SIGNATURE_INVALID: "\u53D1\u884C\u6E05\u5355\u7B7E\u540D\u4E0D\u7B26\uFF0C\u5DF2\u505C\u6B62\uFF1B\u8BF7\u4ECE\u53D7\u4FE1\u4EFB\u7684\u56FA\u5B9A\u7248\u672C\u5165\u53E3\u91CD\u65B0\u53D6\u5F97\u8D44\u6599\u3002",
    RELEASE_HASH_MISMATCH: "\u4E0B\u8F7D\u6216\u79BB\u7EBF\u5305\u7684\u6458\u8981\u4E0D\u7B26\uFF0C\u5DF2\u505C\u6B62\uFF1B\u73B0\u6709\u5B89\u88C5\u4FDD\u6301\u539F\u72B6\u3002",
    RELEASE_PACKAGE_VERSION_MISMATCH: "\u5B89\u88C5\u5305\u4E0E\u53D1\u884C\u6E05\u5355\u8BB0\u5F55\u7684\u7248\u672C\u4E0D\u7B26\uFF0C\u8BF7\u91CD\u65B0\u53D6\u5F97\u56FA\u5B9A\u7248\u672C\u5B89\u88C5\u5305\u3002",
    INSTALL_HOST_PACKAGE_MISMATCH: "\u53D1\u884C\u6E05\u5355\u63D0\u4F9B\u7684\u5B89\u88C5\u5305\u4E0E\u6240\u9009 Agent \u5DE5\u5177\u4E0D\u7B26\uFF0C\u8BF7\u5C06\u5B89\u88C5\u65E5\u5FD7\u4EA4\u7ED9\u7EF4\u62A4\u4EBA\u5458\u6838\u5BF9\u3002",
    RELEASE_SIZE_MISMATCH: "\u4E0B\u8F7D\u6216\u79BB\u7EBF\u5305\u4E0D\u5B8C\u6574\uFF0C\u5DF2\u505C\u6B62\uFF1B\u8BF7\u91CD\u65B0\u4E0B\u8F7D\u540C\u4E00\u56FA\u5B9A\u7248\u672C\u3002",
    RELEASE_PLATFORM_NOT_SUPPORTED: "\u5F53\u524D\u9009\u62E9\u7684 Agent \u5DE5\u5177\u3001\u7CFB\u7EDF\u6216\u67B6\u6784\u6CA1\u6709\u53EF\u7528\u5B89\u88C5\u5305\uFF0C\u8BF7\u67E5\u770B\u652F\u6301\u8868\u3002",
    HARNESS_VERSION_UNSUPPORTED: `\u5F53\u524D DeepSeek Harness \u7248\u672C\u5C1A\u672A\u7EB3\u5165\u672C\u5B89\u88C5\u5668\u7684\u517C\u5BB9\u8303\u56F4\u3002\u6B64\u5B89\u88C5\u5668\u7684\u9002\u914D\u76EE\u6807\u4E3A ${supportedHarnessVersions.join("\u3001")}\uFF0C\u8BF7\u4F7F\u7528\u5339\u914D\u7684\u4E13\u5BB6\u53D1\u884C\u5305\u3002`,
    HARNESS_PACKAGE_HOST_VERSION_MISMATCH: "\u4E13\u5BB6\u5305\u4E0E\u5F53\u524D DeepSeek Harness \u7248\u672C\u4E0D\u5339\u914D\u3002\u8BF7\u9009\u62E9\u5339\u914D\u7684\u53D1\u884C\uFF1B\u65E7\u5305\u4E0E\u6062\u590D\u8BB0\u5F55\u5DF2\u4FDD\u7559\u3002",
    HARNESS_TARGET_UNSUPPORTED: "\u8BF7\u9009\u62E9 DeepSeek Harness \u7684\u684C\u9762\u5E94\u7528\u3001\u547D\u4EE4\u884C\u6216\u53D6\u6D88\u3002",
    HARNESS_USE_DESKTOP_TARGET: "\u5982\u9700\u63A5\u5165 DeepSeek Harness \u684C\u9762\u5E94\u7528\uFF0C\u8BF7\u9009\u62E9\u684C\u9762\u5E94\u7528\u9009\u9879\u3002",
    HARNESS_PROFILE_REQUIRED: "\u8BF7\u8F93\u5165\u6709\u6548\u7684 DeepSeek Harness \u547D\u4EE4\u884C\u914D\u7F6E\u540D\u79F0\u3002",
    HARNESS_COMMAND_REQUIRED: "\u8BF7\u63D0\u4F9B DeepSeek Harness \u539F\u751F dsh \u7684\u7EDD\u5BF9\u8DEF\u5F84\u3002",
    HARNESS_DESKTOP_INITIALIZATION_REQUIRED: `\u8BF7\u5148\u6253\u5F00 DeepSeek Harness \u4E00\u6B21\u3002${harnessDesktopQuit}\uFF0C\u7136\u540E\u91CD\u8BD5\u3002`,
    HARNESS_DESKTOP_CLOSE_REQUIRED: `${harnessDesktopQuit}\uFF0C\u7136\u540E\u91CD\u8BD5\u3002`,
    HARNESS_DESKTOP_LAUNCHER_REQUIRED: "\u8BF7\u4F7F\u7528 DeepSeek Harness \u684C\u9762\u5E94\u7528\u81EA\u5E26\u7684 dsh\uFF08Windows \u4E3A dsh.cmd\uFF09\uFF0C\u5B8C\u5168\u9000\u51FA\u540E\u91CD\u8BD5\u3002",
    HARNESS_DESKTOP_STATUS_UNAVAILABLE: `\u6682\u65F6\u65E0\u6CD5\u6838\u5B9E DeepSeek Harness \u662F\u5426\u5DF2\u9000\u51FA\u3002${harnessDesktopQuit}\uFF0C\u7136\u540E\u91CD\u8BD5\u3002`,
    HARNESS_DESKTOP_INSTALLER_BUSY: "\u53E6\u4E00\u9879\u5B89\u88C5\u64CD\u4F5C\u6B63\u5728\u5904\u7406 DeepSeek Harness \u684C\u9762\u914D\u7F6E\u3002\u8BF7\u7B49\u5B83\u7ED3\u675F\u540E\u518D\u8BD5\u3002",
    HARNESS_UNMANAGED_INSTALLATION_PRESERVED: "\u65E0\u6CD5\u6838\u5BF9 DeepSeek Harness \u4E2D\u8FD9\u4EFD\u4E13\u5BB6\u7684\u539F\u5B89\u88C5\u8BB0\u5F55\uFF0C\u5DF2\u505C\u6B62\u64CD\u4F5C\u3002\u8BF7\u4FDD\u7559\u73B0\u6709\u63D2\u4EF6\uFF0C\u5E76\u5C06\u65E5\u5FD7\u4EA4\u7ED9\u7EF4\u62A4\u4EBA\u5458\u6838\u5BF9\u3002",
    HARNESS_STATE_CONFLICT_PRESERVED: "\u53D1\u73B0\u76F8\u4E92\u51B2\u7A81\u7684 DeepSeek Harness \u4E13\u5BB6\u5B89\u88C5\u8BB0\u5F55\uFF0C\u5DF2\u4FDD\u7559\u73B0\u6709\u63D2\u4EF6\u548C\u8BB0\u5F55\u3002\u8BF7\u5C06\u5B89\u88C5\u65E5\u5FD7\u4EA4\u7ED9\u7EF4\u62A4\u4EBA\u5458\u6838\u5BF9\u3002",
    HARNESS_PENDING_CONFLICT_PRESERVED: "\u4E0A\u6B21 DeepSeek Harness \u4E13\u5BB6\u64CD\u4F5C\u7684\u6062\u590D\u8BB0\u5F55\u4E0E\u73B0\u6709\u5B89\u88C5\u4E0D\u4E00\u81F4\u3002\u8BF7\u5C06\u5B89\u88C5\u65E5\u5FD7\u4EA4\u7ED9\u7EF4\u62A4\u4EBA\u5458\u6838\u5BF9\u3002",
    HARNESS_RESUME_INPUT_MISMATCH: "\u4E0A\u6B21 DeepSeek Harness \u4E13\u5BB6\u64CD\u4F5C\u4F7F\u7528\u4E86\u4E0D\u540C\u7684\u5B89\u88C5\u5305\u3002\u8BF7\u7528\u4E0A\u6B21\u7684\u56FA\u5B9A\u7248\u672C\u5165\u53E3\u6062\u590D\u64CD\u4F5C\u3002",
    HARNESS_MODIFIED_CONTENT_PRESERVED: "\u5DF2\u53D1\u73B0\u4E13\u5BB6\u5305\u5185\u7684\u7528\u6237\u4FEE\u6539\uFF0C\u5185\u5BB9\u5DF2\u4FDD\u7559\uFF1B\u8BF7\u5148\u4FDD\u5B58\u5E76\u6838\u5BF9\u5DEE\u5F02\uFF0C\u518D\u66F4\u65B0\u6216\u5378\u8F7D\u3002",
    HARNESS_USER_OVERRIDE_CONFLICT_PRESERVED: "\u6240\u9009 DeepSeek Harness \u914D\u7F6E\u5DF2\u6709\u8BE5\u4E13\u5BB6\u7684\u81EA\u5B9A\u4E49\u8BBE\u7F6E\u3002\u8BF7\u6838\u5BF9\u8BBE\u7F6E\u540E\u91CD\u8BD5\u3002",
    HARNESS_RESUME_INSTALL_REQUIRED: "\u4E0A\u6B21\u5B89\u88C5\u4FDD\u7559\u4E86\u672A\u5B8C\u6210\u4E8B\u52A1\uFF1B\u8BF7\u7528\u540C\u4E00\u7248\u672C\u548C\u8F93\u5165\u91CD\u65B0\u9009\u62E9\u5B89\u88C5\u6216\u66F4\u65B0\u4EE5\u6062\u590D\u3002",
    INSTALL_CANCELLED: "\u64CD\u4F5C\u5DF2\u53D6\u6D88\uFF0C\u5B89\u88C5\u8BB0\u5F55\u548C\u6062\u590D\u8F93\u5165\u5DF2\u4FDD\u7559\u3002",
    EACCES: "\u65E0\u6CD5\u8BBF\u95EE\u5B89\u88C5\u6240\u9700\u7684\u6587\u4EF6\uFF0C\u8BF7\u68C0\u67E5\u76F8\u5173\u76EE\u5F55\u7684\u6743\u9650\u540E\u91CD\u8BD5\u3002",
    EPERM: "\u65E0\u6CD5\u8BBF\u95EE\u5B89\u88C5\u6240\u9700\u7684\u6587\u4EF6\uFF0C\u8BF7\u68C0\u67E5\u76F8\u5173\u76EE\u5F55\u7684\u6743\u9650\u540E\u91CD\u8BD5\u3002",
    ENOSPC: "\u78C1\u76D8\u7A7A\u95F4\u4E0D\u8DB3\uFF0C\u8BF7\u91CA\u653E\u7A7A\u95F4\u540E\u91CD\u8BD5\u3002"
  };
  const [, code, explanation] = error.message.match(/^([A-Z][A-Z0-9_]+)(?::\s*(.*))?$/s) ?? [];
  const localized = explanation && /[\u3400-\u9fff]/u.test(explanation) ? explanation : null;
  const cacheMessage = /^WORKBUDDY_CACHE_/.test(error.code || code || "") ? installerMessage(error) : null;
  const detail = messages[error.code] || messages[code] || installerDependencyMessage(error) || cacheMessage || localized || (code ? "\u5B89\u88C5\u5668\u9047\u5230\u5F02\u5E38\uFF0C\u8BF7\u5C06\u5B89\u88C5\u65E5\u5FD7\u4EA4\u7ED9\u7EF4\u62A4\u4EBA\u5458\u6838\u5BF9\u3002" : error.message);
  console.error(`\u5B89\u88C5\u672A\u5B8C\u6210\uFF1A${detail}`);
  if (error.message.includes("ERR_PNPM_UNEXPECTED_STORE"))
    console.error(
      "DeepSeek Harness \u4ECD\u5728\u4F7F\u7528\u65E7\u7684 pnpm \u5B58\u50A8\u76EE\u5F55\u3002\u5982\u679C\u4F60\u5DF2\u786E\u8BA4 macOS \u684C\u9762\u5E94\u7528\u7684\u63D2\u4EF6\u914D\u7F6E\u4E3A\u7A7A\uFF0C\u8BF7\u5148\u5B8C\u6210\u6216\u5378\u8F7D\u4E0A\u6B21\u5B89\u88C5\uFF0C\u518D\u4F7F\u7528 --recover-harness-store \u91CD\u88C5\u3002"
    );
  process.exitCode = 2;
}
